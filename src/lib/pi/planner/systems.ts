// What each low-sec system near Jita is worth: every planet's best extraction setup, from the
// owner's own readings where there are any. Pure and client-safe.
import type { PiMarketData, PiSystem, PiSystemPlanet, PlannerCharacter } from "../types.js";
import { programFactor } from "./fees.js";
import type { ProductIndex } from "./fit.js";
import type { ObservationIndex } from "./observations.js";
import type { PlannerSettings } from "./settings.js";
import {
  economicsFor,
  evaluateSetup,
  listSetups,
  rawsOn,
  type Economics,
  type SetupResult,
  type SetupSpec,
} from "./setups.js";

/** Planets a system is scored on: one character's worth. */
export const SCORE_PLANETS = 5;

export interface PlannerContext {
  data: PiMarketData;
  index: ProductIndex;
  settings: PlannerSettings;
  seller: PlannerCharacter;
  owner: PlannerCharacter;
  obs: ObservationIndex;
}

/** Low-sec economics for one planet: its observed tax and rates where entered, the settings'
 *  otherwise. `assumed` lists "lowsecTax" only without an observed tax. */
export function planetEconomics(planet: PiSystemPlanet, ctx: PlannerContext): Economics {
  const { data, settings, seller, owner, obs } = ctx;
  const base = economicsFor("extract", settings, seller, owner);
  const tax = obs.tax.get(planet.id);
  const rateByRaw = new Map<number, number>();
  for (const rawId of rawsOn(data, planet.typeId)) {
    const rate = obs.rate.get(`${planet.id}:${rawId}`);
    if (rate !== undefined) rateByRaw.set(rawId, rate * programFactor(settings.resetDays));
  }
  return {
    ...base,
    customsRate: tax ?? base.customsRate,
    rateByRaw,
    assumed: tax === undefined ? base.assumed : base.assumed.filter((a) => a !== "lowsecTax"),
  };
}

function evaluateAll(specs: SetupSpec[], planet: PiSystemPlanet, eco: Economics, ctx: PlannerContext): SetupResult[] {
  return specs
    .filter((spec) => spec.kind === "extract" && spec.planetTypeId === planet.typeId)
    .flatMap((spec) => evaluateSetup(spec, ctx.index, ctx.data, eco) ?? [])
    .sort((a, b) => b.profit - a.profit);
}

/** Every extraction setup that planet's type allows, evaluated with its economics, best profit
 *  first. Setups with a missing price are absent. */
export function extractionOptions(planet: PiSystemPlanet, ctx: PlannerContext): SetupResult[] {
  return evaluateAll(listSetups(ctx.data), planet, planetEconomics(planet, ctx), ctx);
}

export interface PlanetBest {
  planet: PiSystemPlanet;
  best: SetupResult | null;
}

export interface SystemScore {
  system: PiSystem;
  planets: PlanetBest[];
  /** Sum of the SCORE_PLANETS highest positive best profits. */
  score: number;
  /** True when any figure in the score rests on an assumption. */
  assumed: boolean;
}

/** The best setup of any planet. Planets of a type without readings of their own share one result. */
function bestFinder(ctx: PlannerContext): (planet: PiSystemPlanet) => SetupResult | null {
  const specs = listSetups(ctx.data);
  const unobserved = new Map<number, SetupResult | null>();
  return (planet) => {
    const eco = planetEconomics(planet, ctx);
    const observed = ctx.obs.tax.has(planet.id) || eco.rateByRaw!.size > 0;
    const known = observed ? undefined : unobserved.get(planet.typeId);
    if (known !== undefined) return known;
    const best = evaluateAll(specs, planet, eco, ctx)[0] ?? null;
    if (!observed) unobserved.set(planet.typeId, best);
    return best;
  };
}

/** Systems within settings.maxJumps, by score (best first), then jumps, then name. */
export function scoreSystems(systems: PiSystem[], ctx: PlannerContext): SystemScore[] {
  const bestOf = bestFinder(ctx);
  return systems
    .filter((system) => system.jumps <= ctx.settings.maxJumps)
    .map((system) => {
      const planets = system.planets.map((planet) => ({ planet, best: bestOf(planet) }));
      const scored = planets
        .flatMap(({ best }) => (best !== null && best.profit > 0 ? [best] : []))
        .sort((a, b) => b.profit - a.profit)
        .slice(0, SCORE_PLANETS);
      return {
        system,
        planets,
        score: scored.reduce((sum, best) => sum + best.profit, 0),
        assumed: scored.some((best) => best.assumptions.length > 0),
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.system.jumps - b.system.jumps ||
        a.system.name.localeCompare(b.system.name),
    );
}

/** settings.systemIds that are in `scored`, in the chosen order; when none is, the top-scored
 *  system; [] when `scored` is empty. */
export function chosenSystems(scored: SystemScore[], settings: PlannerSettings): SystemScore[] {
  const chosen = settings.systemIds.flatMap((id) => scored.find((s) => s.system.id === id) ?? []);
  return chosen.length > 0 ? chosen : scored.slice(0, 1);
}
