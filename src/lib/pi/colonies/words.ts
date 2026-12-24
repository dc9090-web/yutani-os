// How the Colonies tab words what it shows. Pure and client-safe: the page and the API share it.
import { piMoney, piUnits } from "../format.js";
import type { ProductIndex } from "../planner/fit.js";
import { nameOf } from "../planner/words.js";
import type { ColonyFlow, ImportLine } from "./flow.js";
import { programOf, programRate, programTotal } from "./program.js";
import type { Attention } from "./status.js";
import type { Colony, ColonyExtractor } from "./types.js";
import type { PriceIndex } from "./value.js";

const DASH = "—";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "3 h", "1 d 4 h", "12 m"; never negative. */
export function spanText(ms: number): string {
  if (ms < HOUR) return `${Math.max(0, Math.floor(ms / MINUTE))} m`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} h`;
  const hours = Math.floor((ms % DAY) / HOUR);
  return `${Math.floor(ms / DAY)} d${hours === 0 ? "" : ` ${hours} h`}`;
}

/** "ran out 2 h ago" | "run out in 6 h", with the verb forms given. */
export function whenText(past: string, future: string, atMs: number, nowMs: number): string {
  return atMs <= nowMs ? `${past} ${spanText(nowMs - atMs)} ago` : `${future} in ${spanText(atMs - nowMs)}`;
}

/** What the colony needs, and when. `unknownRecipe`: it has factories the game data has no recipe for, so
 *  an idle one is not known to be idle. */
export function attentionText({ reason, atMs }: Attention, nowMs: number, unknownRecipe = false): string {
  switch (reason) {
    case "noProgram": return "Extractor has no program";
    case "extractor": return `Extractor ${whenText("ended", "ends", atMs!, nowMs)}`;
    case "inputs": return `Inputs ${whenText("ran out", "run out", atMs!, nowMs)}`;
    case "idle": return unknownRecipe ? "Recipe not known" : "Nothing running";
  }
}

export const COLONIES_EMPTY = "No colonies yet. When a character sets one up in game, it appears here within about half an hour.";

/** The table's standing notes. */
export const COLONIES_NOTES: readonly string[] = [
  "ISK a day is before customs tax and fees.",
  'EVE only updates a colony when you open that planet in game, so stock is as of "Seen in game". Extractor timers stay exact.',
];

export const PARTIAL_NOTE = "* leaves out goods with no price";

/** Names of the goods, comma-separated, each once; a dash for none. */
export const goods = (typeIds: number[], index: ProductIndex): string =>
  [...new Set(typeIds)].map((id) => nameOf(index, id)).join(", ") || DASH;

/** Under the estimate of ISK a day. */
export function estimateNote(someUnpriced: boolean): string {
  return `before customs tax and fees${someUnpriced ? " · some goods have no price" : ""}`;
}

/** "2 of 5 colonies": the slots a character has in use. */
export const slotsText = (used: number, planets: number): string => `${used} of ${planets} colonies`;

/** "Aqueous Liquids · 5 heads · 2.4k an hour · 171k in all", or "No program". No clock in it. */
export function extractorFacts(e: ColonyExtractor, index: ProductIndex): string {
  const p = programOf(e);
  if (p === null) return "No program";
  return [
    nameOf(index, p.productTypeId),
    `${p.heads} head${p.heads === 1 ? "" : "s"}`,
    `${piUnits(programRate(p))} an hour`,
    `${piUnits(programTotal(p))} in all`,
  ].join(" · ");
}

export function factoryLines(flow: ColonyFlow, index: ProductIndex): string[] {
  return [
    ...flow.factories.map(({ outputTypeId, count, share }) => `${count} × ${nameOf(index, outputTypeId)} · ${Math.round(share * 100)}% of full rate`),
    ...(flow.unknownFactories === 0 ? [] : [`${flow.unknownFactories} with an unknown recipe`]),
  ];
}

/** "Water · 1.9k a day · 1.9k in stock", without the run-out. */
export function importFacts({ typeId, perDay, stock }: ImportLine, index: ProductIndex): string {
  return `${nameOf(index, typeId)} · ${piUnits(perDay)} a day · ${piUnits(stock)} in stock`;
}

export function exportLines(flow: ColonyFlow, prices: PriceIndex, index: ProductIndex): string[] {
  return flow.exports.map(({ typeId, perDay }) => {
    const buy = prices.get(typeId)?.buy ?? null;
    const value = buy === null ? DASH : `${piMoney(perDay * buy)} ISK`;
    return `${nameOf(index, typeId)} · ${piUnits(perDay)} a day · ${value} at Jita buy`;
  });
}

export function stockLines(colony: Colony, index: ProductIndex): string[] {
  return colony.stock.map(({ typeId, amount }) => `${nameOf(index, typeId)} · ${piUnits(amount)}`);
}

export function unpricedText(typeIds: number[], index: ProductIndex): string | null {
  return typeIds.length === 0 ? null : `No price for ${typeIds.map((id) => nameOf(index, id)).join(", ")}`;
}

/** Asks the characters whose token lacks the planets scope for a new login; null for none. */
export function scopeNoticeText(names: string[]): string | null {
  if (names.length === 0) return null;
  return `${names.length} ${names.length === 1 ? "character needs" : "characters need"} to log in again so PI can read their colonies: ${names.join(", ")}.`;
}
