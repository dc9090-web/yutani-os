// The Planner tab as the app shows it: the plan for the stored settings, in the page's words. Pure.
import { secClass, secText } from "../../view/format.js";
import { phasesOf, phaseStarts } from "../colonies/phases.js";
import { coloniesPerDay } from "../colonies/total.js";
import type { Colony } from "../colonies/types.js";
import { piMoney, piSignedPercent } from "../format.js";
import { lineText } from "../line.js";
import { PI_LOADING } from "../market-words.js";
import type { ChainResult } from "../planner/chains.js";
import { indexProducts, type ProductIndex } from "../planner/fit.js";
import { indexObservations } from "../planner/observations.js";
import type { Plan, PlanSlot } from "../planner/plan.js";
import { HIGHTECH_PLANET_NAMES } from "../planner/rules.js";
import type { PlannerSettings } from "../planner/settings.js";
import { chainLines, setupLines } from "../planner/setup-lines.js";
import type { Assumption, SetupResult } from "../planner/setups.js";
import { chosenSystems, scoreSystems, type SystemScore } from "../planner/systems.js";
import {
  assumptionText, buildContext, buildTables, planFor, selectedCharacters, sellerOf, slotsWithKeys, type PlannerTables,
} from "../planner/view.js";
import {
  ASSUMED_NOTE, CHAINS_CAPTION, CHAINS_EMPTY, coloniesText, haulText, INPUTS_OPTIONS, inUseText, isAssumed, KIND_LABEL, leftOutText,
  lowestFeesText, MAKE_CAPTION, nameOf, nobodyText, noneInRangeText, placeOf, PLAN_CAPTION, planetCounts, planetsUsedText, planNotes, planTotals,
  planWarningLines, rankingNotes, SELLING_OPTIONS, setupFrom, setupMargin, setupsEmptyText, slotHaul, TOP, warningText, WHERE_CAPTION,
} from "../planner/words.js";
import type { PiMarketData, PiObservations, PiPlanetType, PiSystem, PlannerCharacter } from "../types.js";
import type { PiFact } from "./market.js";

const DASH = "—";

export interface PiPlannerView {
  settings: PiFact[];
  /** Why there is nothing to show: no game data, or nobody selected. Then `body` is null. */
  empty: string | null;
  body: { make: PiSection; chains: PiSection; where: PiWhere; plan: PiPlan } | null;
}

/** A ranked list, best first. `caption`: what its figure is. `top`: how many the page shows before "Show all". */
export interface PiSection { caption: string; empty: string | null; top: number; rows: PiRow[]; notes: string[] }

export interface PiRow {
  /** Unique in its list. */
  key: string;
  typeId: number; name: string;
  /** "Extract" or "Factory"; null for a chain. */
  tag: string | null;
  /** Where it comes from, or where the slot is. */
  detail: string | null;
  /** ISK a day, "4.93M" or "1.33M*". */
  main: string;
  loss: boolean;
  figures: PiFact[];
  lines: string[];
}

export interface PiWhere { caption: string; empty: string | null; top: number; rows: PiSystemRow[]; notes: string[] }

export interface PiSystemRow {
  id: number; name: string; sec: string; secClass: "sec-high" | "sec-low" | "sec-null";
  jumps: number; lowsecJumps: number;
  /** "Barren 3 · Gas 1". */
  planets: string;
  /** "4.1M*" or "—". */
  score: string;
  inUse: boolean;
}

export interface PiPlan {
  caption: string;
  totals: PiFact[];
  /** "Your colonies now make about …", by phase. Empty without colonies. */
  coloniesNow: { from: string | null; text: string }[];
  warnings: string[];
  characters: { id: number; name: string; used: string; slots: PiRow[]; empty: number }[];
  notes: string[];
}

const marked = (figure: string, mark: boolean): string => (mark ? `${figure}*` : figure);
const atRate = (figure: string, assumptions: Assumption[]): string => marked(figure, assumptions.includes("rate"));
/** The assumptions sentence as a panel's last line; none for no assumptions. */
const assumed = (assumptions: Assumption[], settings: PlannerSettings, whose: PlannerCharacter): string[] => {
  const text = assumptionText(assumptions, settings, whose);
  return text === "" ? [] : [text];
};

function settingsFacts(settings: PlannerSettings, selected: PlannerCharacter[]): PiFact[] {
  const { resetDays, maxJumps } = settings;
  const chosen = selected.find((c) => c.id === settings.sellerId);
  const cheapest = sellerOf(selected, { ...settings, sellerId: null });
  return [
    { label: "Reset every", value: `${resetDays} day${resetDays === 1 ? "" : "s"}` },
    { label: "Selling", value: SELLING_OPTIONS.find((o) => o.id === settings.selling)!.label },
    { label: "Seller", value: chosen?.name ?? lowestFeesText(cheapest?.name ?? null) },
    { label: "Factory inputs", value: INPUTS_OPTIONS.find((o) => o.id === settings.inputs)!.label },
    { label: "Search within", value: `${maxJumps} jump${maxJumps === 1 ? "" : "s"} of Jita` },
    { label: "Characters", value: selected.map((c) => c.name).join(", ") || DASH },
  ];
}

interface Context {
  index: ProductIndex;
  planetTypes: PiPlanetType[];
  settings: PlannerSettings;
}

function setupRow(r: SetupResult, owner: PlannerCharacter, { index, planetTypes, settings }: Context): PiRow {
  const { id, kind, productId, needsHightechPlanet } = r.spec;
  const share = setupMargin(r);
  return {
    key: id,
    typeId: productId,
    name: nameOf(index, productId),
    tag: KIND_LABEL[kind],
    detail: `${setupFrom(r.spec, index, planetTypes)}${needsHightechPlanet ? ` · ${HIGHTECH_PLANET_NAMES.join(" or ")} planet` : ""}`,
    main: atRate(piMoney(r.profit), r.assumptions),
    loss: r.profit < 0,
    figures: [
      { label: "Stock needed", value: kind === "extract" ? DASH : piMoney(r.workingCapital) },
      { label: "Margin", value: share === null ? DASH : piSignedPercent(share) },
      { label: "Hauling per reset", value: atRate(haulText(r), r.assumptions) },
      { label: "Setup cost", value: atRate(piMoney(r.fit.cost), r.assumptions) },
    ],
    lines: [...setupLines(r, index, settings.selling).map(lineText), ...assumed(r.assumptions, settings, owner)],
  };
}

function chainRow(r: ChainResult, owner: PlannerCharacter, { index, planetTypes, settings }: Context): PiRow {
  const { stages, lines } = chainLines(r, index, planetTypes, settings.selling);
  return {
    key: String(r.productId),
    typeId: r.productId,
    name: nameOf(index, r.productId),
    tag: null,
    detail: null,
    main: atRate(piMoney(r.profitPerPlanet), r.assumptions),
    loss: r.profitPerPlanet < 0,
    figures: [
      { label: "Planets", value: atRate(r.planets.toFixed(1), r.assumptions) },
      { label: "Profit per day", value: atRate(piMoney(r.profit), r.assumptions) },
    ],
    lines: [...[...stages, ...lines].map(lineText), ...assumed(r.assumptions, settings, owner)],
  };
}

/** A list's rows with what the page says under them, or in place of them. */
function section<T extends { assumptions: Assumption[] }>(
  caption: string, found: T[], leftOut: number, noun: "setup" | "product", top: number, none: string, row: (r: T) => PiRow,
): PiSection {
  if (found.length === 0) return { caption, empty: none, top, rows: [], notes: leftOut === 0 ? [] : [leftOutText(leftOut, noun)] };
  const rate = found.some((r) => r.assumptions.includes("rate"));
  return { caption, empty: null, top, rows: found.map(row), notes: rankingNotes(rate, leftOut, noun) };
}

function sections({ setups, skippedForPrice, chains, chainsSkippedForPrice }: PlannerTables, owner: PlannerCharacter, context: Context) {
  return {
    make: section(MAKE_CAPTION, setups, skippedForPrice, "setup", TOP.make, setupsEmptyText(skippedForPrice), (r) => setupRow(r, owner, context)),
    chains: section(CHAINS_CAPTION, chains, chainsSkippedForPrice, "product", TOP.chains, CHAINS_EMPTY, (r) => chainRow(r, owner, context)),
  };
}

function whereView(systems: PiSystem[], scored: SystemScore[], chosen: SystemScore[], { planetTypes, settings }: Context): PiWhere {
  if (scored.length === 0) return { caption: WHERE_CAPTION, empty: noneInRangeText(systems, settings.maxJumps), top: TOP.where, rows: [], notes: [] };
  const byDefault = !chosen.some(({ system }) => settings.systemIds.includes(system.id));
  return {
    caption: WHERE_CAPTION,
    empty: null,
    top: TOP.where,
    rows: scored.map((row) => {
      const { system, score } = row;
      return {
        id: system.id,
        name: system.name,
        sec: secText(system.security),
        secClass: secClass(system.security),
        jumps: system.jumps,
        lowsecJumps: system.lowsecJumps,
        planets: planetCounts(system, planetTypes),
        score: marked(score > 0 ? piMoney(score) : DASH, row.assumed),
        inUse: chosen.includes(row),
      };
    }),
    notes: [...(scored.some((s) => s.assumed) ? [ASSUMED_NOTE] : []), inUseText(chosen, byDefault)],
  };
}

function slotRow(
  key: string, slot: PlanSlot, character: PlannerCharacter, systems: PiSystem[], { index, settings }: Context,
): PiRow {
  const { spec, assumptions } = slot.result;
  const chain = slot.chainProductId === null ? "" : ` · share of the ${nameOf(index, slot.chainProductId)} chain`;
  return {
    key,
    typeId: spec.productId,
    name: nameOf(index, spec.productId),
    tag: KIND_LABEL[spec.kind],
    detail: `${placeOf(slot, systems)}${chain}`,
    main: marked(piMoney(slot.profit), isAssumed(slot)),
    loss: slot.profit < 0,
    figures: [{ label: "Hauling per reset", value: atRate(haulText(slotHaul(slot)), assumptions) }],
    lines: [
      ...setupLines(slot.result, index, settings.selling, slot).map(lineText),
      ...assumed(assumptions, settings, character),
    ],
  };
}

function planView(
  plan: Plan, systems: PiSystem[], coloniesNow: PiPlan["coloniesNow"], context: Context,
): PiPlan {
  const { index, settings } = context;
  return {
    caption: PLAN_CAPTION,
    totals: planTotals(plan).map((t) => ({ label: t.label, value: marked(t.value, t.marked) })),
    coloniesNow,
    warnings: planWarningLines(plan.warnings, index, settings, systems).map(warningText),
    characters: plan.characters.map(({ character, slots, empty }) => ({
      id: character.id,
      name: character.name,
      used: planetsUsedText(slots.length, character.planets),
      slots: slotsWithKeys(slots).map(({ key, slot }) => slotRow(key, slot, character, systems, context)),
      empty,
    })),
    notes: planNotes(plan),
  };
}

/** What the colonies make now, from each moment it changes. */
function coloniesNowView(colonies: Colony[], market: PiMarketData): PiPlan["coloniesNow"] {
  if (colonies.length === 0) return [];
  return phasesOf(phaseStarts(colonies), (atMs) => ({ text: coloniesText(coloniesPerDay(colonies, market.products, atMs)!) }));
}

export function plannerView({ market, characters, systems, observations, settings, colonies }: {
  market: PiMarketData;
  characters: PlannerCharacter[];
  /** Within the widest search distance; empty until the map is imported. */
  systems: PiSystem[];
  /** The readings, typed and from colonies. */
  observations: PiObservations;
  settings: PlannerSettings;
  colonies: Colony[];
}): PiPlannerView {
  const selected = selectedCharacters(characters, settings);
  const facts = settingsFacts(settings, selected);
  const nothing = (empty: string): PiPlannerView => ({ settings: facts, empty, body: null });
  if (market.products.length === 0) return nothing(PI_LOADING);

  const seller = sellerOf(selected, settings);
  const tables = buildTables(market, selected, seller, settings);
  const planner = buildContext(market, selected, seller, settings, indexObservations(observations));
  const { owner } = tables;
  if (owner === null || planner === null) return nothing(nobodyText(settings));

  const context: Context = { index: indexProducts(market.products), planetTypes: market.planetTypes, settings };
  const scored = scoreSystems(systems, planner);
  const chosen = chosenSystems(scored, settings);
  const inUse = chosen.map((s) => s.system);
  return {
    settings: facts,
    empty: null,
    body: {
      ...sections(tables, owner, context),
      where: whereView(systems, scored, chosen, context),
      plan: planView(planFor(planner, selected, chosen), inUse, coloniesNowView(colonies, market), context),
    },
  };
}
