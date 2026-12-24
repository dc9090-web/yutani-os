// How the Planner tab words what it shows. Pure and client-safe: the page and the API share it.
import { grouped, roman } from "../../view/format.js";
import type { ColoniesTotal } from "../colonies/total.js";
import { piMoney, piPercent, planetLabel } from "../format.js";
import { PI_TIER_LABELS } from "../groups.js";
import type { PiPlanetType, PiSystem } from "../types.js";
import type { ProductIndex } from "./fit.js";
import type { Plan, PlanSlot, PlanWarning } from "./plan.js";
import { HIGHTECH_PLANET_NAMES } from "./rules.js";
import type { PlannerSettings } from "./settings.js";
import type { SetupKind, SetupResult, SetupSpec } from "./setups.js";
import { SCORE_PLANETS, type SystemScore } from "./systems.js";
import { DEFAULT_MIN_LEVEL } from "./view.js";

const DASH = "—";

export interface Option<T> { id: T; label: string }
export const SELLING_OPTIONS: Option<PlannerSettings["selling"]>[] = [
  { id: "instant", label: "Instant" }, { id: "orders", label: "Orders" },
];
export const INPUTS_OPTIONS: Option<PlannerSettings["inputs"]>[] = [
  { id: "bought", label: "Bought in Jita" }, { id: "own", label: "Own extraction only" },
];

/** The seller's choice that names nobody, with whom it comes to. */
export function lowestFeesText(name: string | null): string {
  return name === null ? "Lowest fees" : `Lowest fees (${name})`;
}

/** How many rows of each ranked list are shown before "Show all". */
export const TOP = { make: 15, chains: 10, where: 10 } as const;

/** What each list's figure is, for a client without the page's column headings. */
export const MAKE_CAPTION = "ISK a day for one planet, after taxes and fees";
export const CHAINS_CAPTION = "ISK a day per planet, nothing bought, after taxes and fees";
export const WHERE_CAPTION = `Score per day, on one character's best ${SCORE_PLANETS} planets`;
export const PLAN_CAPTION = "ISK a day per planet, after taxes and fees";

/** "2 of 6 planets used", beside a character's name in the plan. */
export function planetsUsedText(used: number, planets: number): string {
  return `${used} of ${planets} planet${planets === 1 ? "" : "s"} used`;
}

export const KIND_LABEL: Readonly<Record<SetupKind, string>> = { extract: "Extract", factory: "Factory" };

export function nameOf(index: ProductIndex, typeId: number): string {
  return index.get(typeId)?.name ?? `Type ${typeId}`;
}

export function planetName(planetTypes: PiPlanetType[], typeId: number | null): string {
  return planetTypes.find((p) => p.typeId === typeId)?.name ?? `Type ${typeId}`;
}

/** Where the product comes from: the planet type, or a factory's tiers ("processed → refined"). */
export function setupFrom(spec: SetupSpec, index: ProductIndex, planetTypes: PiPlanetType[]): string {
  if (spec.kind === "extract") return planetName(planetTypes, spec.planetTypeId);
  const tier = index.get(spec.productId)?.tier ?? 0;
  return PI_TIER_LABELS.slice(tier - (spec.depth ?? 1), tier + 1).join(" → ").toLowerCase();
}

/** m³ per reset, of a setup, a slot of the plan or, without a `spec`, the whole plan. */
interface Haul { spec?: SetupSpec; haulInM3: number; haulOutM3: number }

/** "24,077 m³ in · 5,940 m³ out"; an extraction planet only hauls out. Breaks only after the dot. */
export function haulText({ spec, haulInM3, haulOutM3 }: Haul): string {
  const out = `${grouped(Math.round(haulOutM3))}\u00a0m³\u00a0out`;
  return spec?.kind === "extract" ? out : `${grouped(Math.round(haulInM3))}\u00a0m³\u00a0in\u00a0· ${out}`;
}

/** What a slot really hauls: a chain's planet may ship less than its setup could. */
export function slotHaul({ result, haulInM3, haulOutM3 }: PlanSlot): Haul {
  return { spec: result.spec, haulInM3, haulOutM3 };
}

/** What limits the plan, then what it assumes, then what the market does to it. */
const WARNING_ORDER: Readonly<Record<PlanWarning["kind"], number>> = {
  noSystem: 0, extractionFull: 1, chainTooBig: 2, emptySlots: 3,
  assumedRate: 4, assumedTax: 5,
  shareCap: 6, noBook: 7, sellsAndBuys: 8, missingPrice: 9,
};

/** One warning in words. With `names`, the sentence is about those products and ends in their list. */
export interface WarningLine { sentence: string; names: string[] }

/** The warnings as the page lists them: in order of weight, and those that only differ in their product
 *  as one. `systems`: those in use. */
export function planWarningLines(
  warnings: PlanWarning[], index: ProductIndex, { shareCap, inputs }: PlannerSettings, systems: PiSystem[],
): WarningLine[] {
  const own = inputs === "own";
  const noPlanetLeft = warnings.some((w) => w.kind === "extractionFull") || (own && systems.every((s) => s.planets.length === 0));
  // With nothing bought a factory cannot run without extraction, so the planets are the whole reason.
  const whyEmpty = !noPlanetLeft ? "nothing else makes a profit"
    : `extraction has no planet left${own ? "" : ", and no factory makes a profit"}`;
  const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
  const areEmpty = (n: number) => `${count(n, "slot")} ${n === 1 ? "is" : "are"} empty`;
  const rest = (n: number) => `${count(n, "planet")} ${n === 1 ? "rests" : "rest"}`;

  const sentenceOf = (w: PlanWarning): string => {
    switch (w.kind) {
      case "shareCap":
        return `The plan stops ${w.side === "bought" ? "buying" : "selling"} at ${piPercent(shareCap)} of what is on the market per reset`;
      case "noBook":
        return "The market has nothing on the side of the order book the plan needs, so the plan cannot trade there";
      case "sellsAndBuys":
        return "The plan both sells and buys, because it does not move goods between your own planets";
      case "missingPrice":
        return `${w.count === 1 ? "1 setup or chain" : `${w.count} setups or chains`} left out: a price is missing.`;
      case "extractionFull":
        return `Extraction ran out of planets while ${count(w.unusedSlots, "slot")} ${w.unusedSlots === 1 ? "was" : "were"} still free. Add a system under Where.`;
      case "chainTooBig":
        return `${nameOf(index, w.productId)}: a full chain needs ${count(w.planets, "planet")}, more than this plan can give it. Buying inputs in Jita, or choosing more systems, changes that. The count is at the assumed extraction rate.`;
      case "noSystem":
        return "No low-sec system chosen: extraction has nowhere to go.";
      case "emptySlots":
        if (w.reason === "capReached") return `${areEmpty(w.count)}: the market share cap, or an empty order book, keeps out what else would make a profit.`;
        return `${areEmpty(w.count)}: ${whyEmpty}.`;
      case "assumedRate":
        return `${rest(w.slots)} on the assumed extraction rate.`;
      case "assumedTax":
        return `${rest(w.slots)} on an assumed customs tax.`;
      default: {
        const unhandled: never = w;
        return unhandled;
      }
    }
  };

  const lines = new Map<string, WarningLine>();
  for (const w of [...warnings].sort((a, b) => WARNING_ORDER[a.kind] - WARNING_ORDER[b.kind])) {
    const sentence = sentenceOf(w);
    const line = lines.get(sentence) ?? { sentence, names: [] };
    if (w.kind === "shareCap" || w.kind === "noBook" || w.kind === "sellsAndBuys") line.names.push(nameOf(index, w.productId));
    lines.set(sentence, line);
  }
  return [...lines.values()];
}

/** A warning as one line, with every name. */
export function warningText({ sentence, names }: WarningLine): string {
  return names.length === 0 ? sentence : `${sentence}: ${names.join(", ")}.`;
}

/** What the asterisk means under "Where", whose figures lose it only once rate and tax were both read in-game. */
export const ASSUMED_NOTE = "* rests on an assumed extraction rate or customs tax";

/** Profit as a fraction of revenue. */
export const setupMargin = (r: SetupResult): number | null => (r.revenue === 0 ? null : r.profit / r.revenue);

export function setupsEmptyText(skippedForPrice: number): string {
  return skippedForPrice === 0 ? "No setup fits the command centre." : "No setup can be ranked.";
}

export const CHAINS_EMPTY = "No product can be made and priced this way.";

export function leftOutText(count: number, noun: "setup" | "product"): string {
  return `${count} ${noun}${count === 1 ? "" : "s"} left out: a price is missing`;
}

/** RankingFoot's lines: the asterisk's meaning when `marked`, the customs tax, what was left out. */
export function rankingNotes(marked: boolean, leftOut: number, noun: "setup" | "product"): string[] {
  return [
    ...(marked ? ["* rests on the assumed extraction rate"] : []),
    "Every profit rests on an assumed customs tax",
    ...(leftOut === 0 ? [] : [leftOutText(leftOut, noun)]),
  ];
}

/** In place of the tables when there is nobody to plan for. */
export function nobodyText(settings: PlannerSettings): string {
  return settings.characterIds === null
    ? `No character has Command Center Upgrades ${roman(DEFAULT_MIN_LEVEL)} or higher yet. Tick a character to plan for them.`
    : "Select at least one character to rank setups.";
}

/** "Barren 3 · Gas 2", in the order of the planet types. */
export function planetCounts({ planets }: PiSystem, planetTypes: PiPlanetType[]): string {
  const counts = planetTypes.flatMap(({ typeId, name }) => {
    const count = planets.filter((p) => p.typeId === typeId).length;
    return count === 0 ? [] : `${name} ${count}`;
  });
  return counts.length === 0 ? DASH : counts.join(" · ");
}

export function noneInRangeText(systems: PiSystem[], maxJumps: number): string {
  // Jita always has low-sec around it: without any, the map has not been imported yet.
  if (systems.length === 0) return "The map is still loading. It arrives a few minutes after an update; reload shortly.";
  const jumps = (n: number) => `${n} jump${n === 1 ? "" : "s"}`;
  const nearest = Math.min(...systems.map((s) => s.jumps));
  return `No low-sec system within ${jumps(maxJumps)} of Jita. The nearest is ${jumps(nearest)} away.`;
}

/** Which systems the plan uses, in their order: the table may be sorted otherwise, or not show them all. */
export function inUseText(chosen: SystemScore[], byDefault: boolean): string {
  const names = chosen.map((s) => s.system.name).join(", ");
  if (byDefault) return `In use: ${names}, the top score, until you tick one`;
  return `${chosen.length === 1 ? "In use" : "In use, in this order"}: ${names}`;
}

/** "Tama IV", or what kind of high-sec planet a factory needs. */
export function placeOf({ place, result }: PlanSlot, systems: PiSystem[]): string {
  if (place === null) return `Any high-sec ${result.spec.needsHightechPlanet ? `${HIGHTECH_PLANET_NAMES.join(" or ")} ` : ""}planet`;
  const system = systems.find((s) => s.id === place.systemId);
  const planet = system?.planets.find((p) => p.id === place.planetId);
  return system && planet ? planetLabel(system.name, planet.index) : `Planet ${place.planetId}`;
}

/** A share of a chain rests on the taxes, and nearly always the rates, of the chain's other planets too. */
export const isAssumed = ({ chainProductId, result }: PlanSlot): boolean => chainProductId !== null || result.assumptions.length > 0;

/** Label, value and whether it carries the asterisk, in the page's order. */
export function planTotals({ totals, characters }: Plan): { label: string; value: string; marked: boolean }[] {
  const slots = characters.flatMap((c) => c.slots);
  const assumed = slots.some(isAssumed);
  const rate = slots.some((s) => s.result.assumptions.includes("rate"));
  return [
    { label: "Profit per day", value: piMoney(totals.profitPerDay), marked: assumed },
    { label: "Profit per month", value: piMoney(totals.profitPerMonth), marked: assumed },
    { label: "Setup cost, once", value: piMoney(totals.setupCost), marked: rate },
    { label: "Hauling per reset", value: haulText(totals), marked: rate },
    { label: "Working capital", value: piMoney(totals.workingCapital), marked: false },
  ];
}

/** What the totals rest on and how chains are counted. */
export function planNotes({ characters }: Plan): string[] {
  const slots = characters.flatMap((c) => c.slots);
  const chained = slots.some((s) => s.chainProductId !== null);
  return [
    ...(slots.some(isAssumed) ? [ASSUMED_NOTE] : []),
    ...(chained ? [
      "Hauling counts goods moved between your own planets twice: out of one planet and into the next.",
      "A chain's profit is shared evenly across its planets.",
    ] : []),
  ];
}

export function coloniesText({ perDay, someUnpriced }: ColoniesTotal): string {
  const figure = perDay === null ? DASH : piMoney(perDay);
  return `Your colonies now make about ${figure} a day, before customs tax and fees.${someUnpriced ? " Some goods have no price." : ""}`;
}
