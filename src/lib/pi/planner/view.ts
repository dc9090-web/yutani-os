// What the Planner tab shows: whose planets, who sells, and the rows of its tables. Pure and client-safe.
import { grouped } from "../../view/format.js";
import { piPercent } from "../format.js";
import type { PiMarketData, PiPrice, PlannerCharacter } from "../types.js";
import { rankChains, type ChainResult } from "./chains.js";
import { brokerFee, highsecRate, programFactor, salesTax } from "./fees.js";
import { indexProducts } from "./fit.js";
import type { ObservationIndex } from "./observations.js";
import { buildPlan, type Plan, type PlanSlot } from "./plan.js";
import { RATE_REFERENCE_DAYS } from "./rules.js";
import { MAX_SYSTEMS, type PlannerSettings } from "./settings.js";
import { economicsFor, evaluateSetup, listSetups, type Assumption, type SetupResult } from "./setups.js";
import type { PlannerContext, SystemScore } from "./systems.js";

/** Command Center Upgrades from which a character is selected until the user chooses. */
export const DEFAULT_MIN_LEVEL = 4;

export function selectedCharacters(all: PlannerCharacter[], settings: PlannerSettings): PlannerCharacter[] {
  const ids = settings.characterIds;
  return all.filter((c) => (ids === null ? c.ccLevel >= DEFAULT_MIN_LEVEL : ids.includes(c.id)));
}

const combinedFees = (c: PlannerCharacter): number => salesTax(c.accounting) + brokerFee(c.brokerRelations);

/** The chosen seller while selected; otherwise whoever has the lowest combined fees, ties by name. */
export function sellerOf(selected: PlannerCharacter[], settings: PlannerSettings): PlannerCharacter | null {
  const chosen = selected.find((c) => c.id === settings.sellerId);
  const [cheapest] = [...selected].sort((a, b) => combinedFees(a) - combinedFees(b) || a.name.localeCompare(b.name));
  return chosen ?? cheapest ?? null;
}

/** Whose planets the tables describe: the highest command centre level, then Customs Code Expertise. */
export function ownerOf(selected: PlannerCharacter[]): PlannerCharacter | null {
  const [best] = [...selected].sort((a, b) => b.ccLevel - a.ccLevel || b.customsCodeExpertise - a.customsCodeExpertise);
  return best ?? null;
}

export interface PlannerTables {
  /** By profit, best first. */
  setups: SetupResult[];
  /** Setups that would fit but need a price that is missing. */
  skippedForPrice: number;
  /** By profit per planet, best first. */
  chains: ChainResult[];
  /** Products that could be made this way but whose own price is missing. */
  chainsSkippedForPrice: number;
  /** The tables show this character's planets: the best case among the selected. */
  owner: PlannerCharacter | null;
}

/** Stands in for missing prices, only to tell a setup without a price from one that does not fit. */
const ANY_PRICE: PiPrice = {
  sell: 1, buy: 1, sellPercentile: 1, buyPercentile: 1,
  sellVolume: 1, buyVolume: 1, sellOrders: 1, buyOrders: 1, jitaAt: "",
};

export function buildTables(
  market: PiMarketData,
  selected: PlannerCharacter[],
  seller: PlannerCharacter | null,
  settings: PlannerSettings,
): PlannerTables {
  const owner = ownerOf(selected);
  if (owner === null || seller === null) return { setups: [], skippedForPrice: 0, chains: [], chainsSkippedForPrice: 0, owner: null };

  const index = indexProducts(market.products);
  const fullyPriced = indexProducts(market.products.map((p) => ({ ...p, price: ANY_PRICE })));
  const eco = {
    extract: economicsFor("extract", settings, seller, owner),
    factory: economicsFor("factory", settings, seller, owner),
  };

  const setups: SetupResult[] = [];
  let skippedForPrice = 0;
  for (const spec of listSetups(market)) {
    const result = evaluateSetup(spec, index, market, eco[spec.kind]);
    if (result) setups.push(result);
    else if (evaluateSetup(spec, fullyPriced, market, eco[spec.kind])) skippedForPrice++;
  }
  setups.sort((a, b) => b.profit - a.profit);
  const ranked = rankChains(index, market, eco.extract, eco.factory);
  return { setups, skippedForPrice, chains: ranked.chains, chainsSkippedForPrice: ranked.skippedForPrice, owner };
}

/** What systems are scored with: the same owner and seller as the tables. Null when nobody is selected. */
export function buildContext(
  market: PiMarketData,
  selected: PlannerCharacter[],
  seller: PlannerCharacter | null,
  settings: PlannerSettings,
  obs: ObservationIndex,
): PlannerContext | null {
  const owner = ownerOf(selected);
  if (owner === null || seller === null) return null;
  return { data: market, index: indexProducts(market.products), settings, seller, owner, obs };
}

/** The settings with a system ticked, last in the order, or unticked. Ticked systems that are out of
 *  range are kept for when the search widens again, unless their places are needed. */
export function toggleSystem(settings: PlannerSettings, id: number, inRange: SystemScore[]): PlannerSettings {
  const { systemIds } = settings;
  if (systemIds.includes(id)) return { ...settings, systemIds: systemIds.filter((s) => s !== id) };
  const kept = systemIds.length < MAX_SYSTEMS ? systemIds : systemIds.filter((s) => inRange.some(({ system }) => system.id === s));
  return { ...settings, systemIds: [...kept, id].slice(0, MAX_SYSTEMS) };
}

/** The plan for the selected characters' planets, with the systems in use. */
export function planFor(context: PlannerContext, selected: PlannerCharacter[], chosen: SystemScore[]): Plan {
  const { data, index, settings, seller, obs } = context;
  return buildPlan({ data, index, settings, seller, obs, characters: selected, systems: chosen.map((s) => s.system) });
}

/** One character's slots, each with a key that names it for as long as the plan holds one like it:
 *  the setup and its planet, or which of several like factories it is. */
export function slotsWithKeys(slots: PlanSlot[]): { key: string; slot: PlanSlot }[] {
  const alike = new Map<string, number>();
  return slots.map((slot) => {
    const name = `${slot.characterId}:${slot.result.spec.id}:${slot.place?.planetId ?? "any"}`;
    const nth = (alike.get(name) ?? 0) + 1;
    alike.set(name, nth);
    return { key: `${name}:${nth}`, slot };
  });
}

const ASSUMPTION_ORDER: readonly Assumption[] = ["lowsecTax", "rate", "highsecTax"];

/** "Assumes 10% low-sec customs tax and 1,500 per head per hour (3-day program)." Empty for no assumptions. */
export function assumptionText(assumptions: Assumption[], settings: PlannerSettings, owner: PlannerCharacter): string {
  const { resetDays, lowsecRate, lowsecTax, highsecOwnerTax } = settings;
  const words: Record<Assumption, () => string> = {
    lowsecTax: () => `${piPercent(lowsecTax)} low-sec customs tax`,
    rate: () => {
      const scaled = resetDays === RATE_REFERENCE_DAYS ? "" : `, scaled from ${grouped(lowsecRate)} at ${RATE_REFERENCE_DAYS} days`;
      return `${grouped(Math.round(lowsecRate * programFactor(resetDays)))} per head per hour (${resetDays}-day program${scaled})`;
    },
    highsecTax: () => {
      const npc = highsecRate(owner.customsCodeExpertise, 0);
      const total = highsecRate(owner.customsCodeExpertise, highsecOwnerTax);
      return `${piPercent(total)} high-sec customs tax (${piPercent(highsecOwnerTax)} owner + ${piPercent(npc)} NPC for ${owner.name})`;
    },
  };
  const parts = ASSUMPTION_ORDER.filter((a) => assumptions.includes(a)).map((a) => words[a]());
  const last = parts.pop();
  if (last === undefined) return "";
  return `Assumes ${parts.length === 0 ? last : `${parts.join(", ")} and ${last}`}.`;
}
