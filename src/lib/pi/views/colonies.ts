// The Colonies tab as the app shows it, in the page's words. Pure. Nothing in it depends on the clock:
// every state a colony will pass through is in `phases`, and the client picks the one in force.
import { secClass, secText } from "../../view/format.js";
import { colonyFlow } from "../colonies/flow.js";
import { phasesOf, phaseStarts } from "../colonies/phases.js";
import { programOf } from "../colonies/program.js";
import { colonyDue, type DueReason } from "../colonies/status.js";
import { indexesOf, totalValue } from "../colonies/total.js";
import type { Colony, PiColoniesData } from "../colonies/types.js";
import { colonyValue } from "../colonies/value.js";
import {
  attentionText, COLONIES_EMPTY, COLONIES_NOTES, estimateNote, exportLines, extractorFacts, factoryLines, goods,
  importFacts, PARTIAL_NOTE, scopeNoticeText, slotsText, stockLines, unpricedText,
} from "../colonies/words.js";
import { piMoney } from "../format.js";
import { indexProducts, type ProductIndex } from "../planner/fit.js";
import type { PiMarketData } from "../types.js";

const DASH = "—";

export interface PiColoniesView {
  /** Who must log in again on the site; null for nobody. */
  scopeNotice: string | null;
  /** "3 of 9". */
  used: string;
  /** By name. `checkedAt` ISO, null: not checked yet. */
  characters: { id: number; name: string; slots: string; checkedAt: string | null }[];
  /** All colonies together, by phase. Empty without colonies. */
  totals: { from: string | null; isk: string; note: string }[];
  empty: string | null;
  /** By character, then planet. The client sorts by what is due. */
  colonies: PiColonyView[];
  notes: string[];
}

export interface PiColonyView {
  key: string;
  characterName: string; planetName: string; planetType: string; ccLevel: number;
  sec: string; secClass: "sec-high" | "sec-low" | "sec-null";
  /** Names, or "—". */
  extracting: string;
  /** ISO: when the owner last opened the planet in game. */
  lastUpdate: string;
  /** `endsAt` null: no program. */
  extractors: { text: string; endsAt: string | null }[];
  stock: string[];
  /** At least one. */
  phases: PiColonyPhase[];
}

/** What holds from `from` until the next phase. The first phase has `from` null. */
export interface PiColonyPhase {
  from: string | null;
  /** Names, or "—". */
  making: string;
  /** "152k", "152k*", "—". */
  isk: string;
  loss: boolean;
  /** Tie order. `at` ISO; null: now. */
  due: { reason: DueReason; at: string | null }[];
  /** Shown when `due` is empty. */
  idle: string;
  factories: string[];
  imports: { text: string; runsOutAt: string }[];
  exports: string[];
  /** "No price for Raw A"; null when every good has one. */
  unpriced: string | null;
}

const iso = (ms: number): string => new Date(ms).toISOString();

type Indexes = ReturnType<typeof indexesOf>;

function phaseAt(colony: Colony, { recipes, prices }: Indexes, index: ProductIndex, atMs: number): Omit<PiColonyPhase, "from"> {
  const flow = colonyFlow(colony, recipes, atMs);
  const { perDay, unpriced } = colonyValue(flow, prices);
  const mark = unpriced.length > 0 ? "*" : "";
  return {
    making: goods(flow.exports.map((e) => e.typeId), index),
    isk: perDay === null ? DASH : `${piMoney(perDay)}${mark}`,
    loss: perDay !== null && perDay < 0,
    due: colonyDue(colony, flow).map((d) => ({ reason: d.reason, at: d.atMs === null ? null : iso(d.atMs) })),
    idle: attentionText({ state: "idle", reason: "idle", atMs: null }, atMs, flow.unknownFactories > 0),
    factories: factoryLines(flow, index),
    imports: flow.imports.map((line) => ({ text: importFacts(line, index), runsOutAt: iso(line.runsOutMs) })),
    exports: exportLines(flow, prices, index),
    unpriced: unpricedText(unpriced, index),
  };
}

function colonyViewOf(colony: Colony, indexes: Indexes, index: ProductIndex): PiColonyView {
  const programs = colony.extractors.map(programOf);
  return {
    key: `${colony.characterId}:${colony.planetId}`,
    characterName: colony.characterName,
    planetName: colony.planetName,
    planetType: colony.planetType,
    ccLevel: colony.ccLevel,
    sec: secText(colony.security),
    secClass: secClass(colony.security),
    extracting: goods(programs.flatMap((p) => p?.productTypeId ?? []), index),
    lastUpdate: colony.lastUpdate,
    extractors: colony.extractors.map((e, i) => ({
      text: extractorFacts(e, index),
      endsAt: programs[i] ? iso(programs[i].expiryMs) : null,
    })),
    stock: stockLines(colony, index),
    phases: phasesOf(phaseStarts([colony]), (atMs) => phaseAt(colony, indexes, index, atMs)),
  };
}

export function coloniesView({ characters, colonies }: PiColoniesData, market: PiMarketData): PiColoniesView {
  const index = indexProducts(market.products);
  const indexes = indexesOf(market.products);
  const views = colonies.map((c) => colonyViewOf(c, indexes, index));
  const totals = colonies.length === 0 ? [] : phasesOf(phaseStarts(colonies), (atMs) => {
    const { perDay, someUnpriced } = totalValue(colonies.map((c) => colonyValue(colonyFlow(c, indexes.recipes, atMs), indexes.prices)));
    return { isk: perDay === null ? DASH : piMoney(perDay), note: estimateNote(someUnpriced) };
  });
  const marked = views.some((v) => v.phases.some((p) => p.isk.endsWith("*")));

  return {
    scopeNotice: scopeNoticeText(characters.filter((c) => !c.hasScope).map((c) => c.name)),
    used: `${colonies.length} of ${characters.reduce((sum, c) => sum + c.planets, 0)}`,
    characters: characters.map(({ id, name, planets, checkedAt }) => ({
      id, name, checkedAt,
      slots: slotsText(colonies.filter((c) => c.characterId === id).length, planets),
    })),
    totals,
    empty: colonies.length === 0 ? COLONIES_EMPTY : null,
    colonies: views,
    notes: [...(marked ? [PARTIAL_NOTE] : []), ...COLONIES_NOTES],
  };
}
