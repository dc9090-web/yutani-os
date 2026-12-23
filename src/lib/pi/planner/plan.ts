// The plan: a setup for every planet slot of the selected characters. A greedy choice, not a proven
// optimum: the best-paid setup that still fits is placed first. Pure and client-safe.
//
// Slots, planets in use and the units traded so far live in a `Draft`. They only ever fill up, so a
// setup that did not fit once never fits later: one pass over the candidates, repeating each while
// it fits, is the same as looking for the best that fits before every slot.
import type { PiMarketData, PiProduct, PiSystem, PlannerCharacter } from "../types.js";
import type { ProductIndex } from "./fit.js";
import type { ObservationIndex } from "./observations.js";
import type { PlannerSettings } from "./settings.js";
import {
  buyPrice,
  economicsFor,
  evaluateSetup,
  listSetups,
  sellPrice,
  type Assumption,
  type SetupResult,
  type SetupSpec,
} from "./setups.js";
import { extractionOptions } from "./systems.js";

export interface PlanSlot {
  characterId: number;
  result: SetupResult;
  /** null = any high-sec planet (Barren or Temperate when result.spec.needsHightechPlanet). */
  place: { systemId: number; planetId: number } | null;
  /** Own-extraction mode: the final product of the chain this slot belongs to. */
  chainProductId: number | null;
  /** ISK per day this slot adds to the plan. */
  profit: number;
}

export type PlanWarning =
  | { kind: "shareCap"; productId: number; side: "sold" | "bought" }
  | { kind: "noBook"; productId: number }
  /** Setups left out because a price is missing; extraction only for planet types on offer. */
  | { kind: "missingPrice"; count: number }
  /** `unusedSlots`: free when the last usable planet was taken. Factories may have filled them since. */
  | { kind: "extractionFull"; unusedSlots: number }
  | { kind: "noSystem" }
  | { kind: "emptySlots"; count: number; reason: "nothingProfits" | "capReached" }
  | { kind: "sellsAndBuys"; productId: number }
  | { kind: "assumedRate"; slots: number }
  | { kind: "assumedTax"; slots: number };

/** Hauling and working capital are per reset. */
export interface PlanTotals {
  profitPerDay: number;
  profitPerMonth: number;
  setupCost: number;
  haulInM3: number;
  haulOutM3: number;
  workingCapital: number;
}

export interface Plan {
  /** By name, then id; each one's slots in the order they were filled. */
  characters: { character: PlannerCharacter; slots: PlanSlot[]; empty: number }[];
  totals: PlanTotals;
  warnings: PlanWarning[];
}

export interface PlanInput {
  data: PiMarketData;
  index: ProductIndex;
  settings: PlannerSettings;
  /** The selected characters; each has `planets` slots. */
  characters: PlannerCharacter[];
  seller: PlannerCharacter;
  obs: ObservationIndex;
  /** The chosen systems, in order. */
  systems: PiSystem[];
}

type Side = "sold" | "bought";

/** Units of one product a placement sells or buys in one reset. */
interface Trade {
  productId: number;
  side: Side;
  units: number;
}

/** Why the share cap refuses a trade. */
type Refusal = Extract<PlanWarning, { kind: "shareCap" | "noBook" }>;

interface Seat {
  character: PlannerCharacter;
  slots: PlanSlot[];
}

interface Candidate {
  seat: Seat;
  result: SetupResult;
  place: PlanSlot["place"];
  /** Position of the planet: chosen systems in order, then planet index. 0 for factories. */
  planetRank: number;
  trades: Trade[];
}

const DAYS_PER_MONTH = 30;
/** Room for rounding, so that trading exactly the cap is allowed. */
const EPSILON = 1e-9;

/** Units of a product the whole plan may sell (or buy) in one reset: shareCap × the book side the
 *  spec's table names for the selling mode. Null when that side's volume is missing or zero. */
export function capUnits(product: PiProduct, settings: PlannerSettings, side: Side): number | null {
  // Instant trades take from the other side of the book; orders queue on their own side.
  const usesBuySide = (settings.selling === "instant") === (side === "sold");
  const volume = usesBuySide ? product.price?.buyVolume : product.price?.sellVolume;
  return volume ? volume * settings.shareCap : null;
}

/** What is filled so far: slots, planets, and units traded per product. */
class Draft {
  readonly seats: Seat[];
  private readonly planets = new Set<number>();
  private readonly traded: Record<Side, Map<number, number>> = { sold: new Map(), bought: new Map() };

  constructor(private readonly input: PlanInput) {
    this.seats = input.characters
      .map((character) => ({ character, slots: [] }))
      .sort((a, b) => byName(a.character, b.character));
  }

  free(seat: Seat): number {
    return seat.character.planets - seat.slots.length;
  }

  freeSlots(): number {
    return this.seats.reduce((sum, seat) => sum + this.free(seat), 0);
  }

  isTaken(place: PlanSlot["place"]): boolean {
    return place !== null && this.planets.has(place.planetId);
  }

  /** What the share cap has against these trades; empty when they fit. One trade per product and side. */
  refusals(trades: Trade[]): Refusal[] {
    return trades.flatMap(({ productId, side, units }): Refusal[] => {
      const product = this.input.index.get(productId);
      const cap = product ? capUnits(product, this.input.settings, side) : null;
      if (cap === null) return [{ kind: "noBook", productId }];
      const total = (this.traded[side].get(productId) ?? 0) + units;
      return total > cap * (1 + EPSILON) ? [{ kind: "shareCap", productId, side }] : [];
    });
  }

  place(seat: Seat, slot: PlanSlot, trades: Trade[]): void {
    seat.slots.push(slot);
    if (slot.place) this.planets.add(slot.place.planetId);
    for (const { productId, side, units } of trades) {
      this.traded[side].set(productId, (this.traded[side].get(productId) ?? 0) + units);
    }
  }

  /** Products the plan both sells and buys, by type id. */
  soldAndBought(): number[] {
    return [...this.traded.sold.keys()].filter((id) => this.traded.bought.has(id)).sort((a, b) => a - b);
  }
}

function byName(a: PlannerCharacter, b: PlannerCharacter): number {
  return a.name.localeCompare(b.name) || a.id - b.id;
}

/** Best profit first. On a tie extraction goes to the character with the highest high-sec tax, which
 *  keeps the low-tax characters' slots for factories. */
function byPreference(a: Candidate, b: Candidate): number {
  const [specA, specB] = [a.result.spec, b.result.spec];
  if (a.result.profit !== b.result.profit) return b.result.profit - a.result.profit;
  if (specA.id !== specB.id) return specA.id < specB.id ? -1 : 1;
  const [charA, charB] = [a.seat.character, b.seat.character];
  const byTax = specA.kind === "extract" ? charA.customsCodeExpertise - charB.customsCodeExpertise : 0;
  return byTax || byName(charA, charB) || a.planetRank - b.planetRank;
}

function tradesOf(result: SetupResult, resetDays: number): Trade[] {
  return [
    { productId: result.spec.productId, side: "sold", units: result.outputPerDay * resetDays },
    ...result.inputsPerDay.map(
      ({ typeId, units }): Trade => ({ productId: typeId, side: "bought", units: units * resetDays }),
    ),
  ];
}

/** `make` with its result kept per key. */
function memo<K, V>(make: (key: K) => V): (key: K) => V {
  const known = new Map<K, V>();
  return (key) => {
    if (!known.has(key)) known.set(key, make(key));
    return known.get(key)!;
  };
}

/** Each factory setup at each character's own skills. */
function factoryCandidates(input: PlanInput, seats: Seat[]): Candidate[] {
  const { data, index, settings, seller } = input;
  const specs = listSetups(data).filter((spec) => spec.kind === "factory");
  return seats.flatMap((seat) => {
    const eco = economicsFor("factory", settings, seller, seat.character);
    return specs.flatMap((spec) => {
      const result = evaluateSetup(spec, index, data, eco);
      return result ? [{ seat, result, place: null, planetRank: 0, trades: tradesOf(result, settings.resetDays) }] : [];
    });
  });
}

/** Each extraction setup on each planet of the chosen systems, for each character. */
function extractionCandidates(input: PlanInput, seats: Seat[]): Candidate[] {
  const { data, index, settings, seller, obs, systems } = input;
  const planets = systems.flatMap((system) =>
    [...system.planets]
      .sort((a, b) => a.index - b.index || a.id - b.id)
      .map((planet) => ({ planet, place: { systemId: system.id, planetId: planet.id } })),
  );
  // Of the owner's skills, only the command center level matters to low-sec extraction.
  const candidatesAt = memo((ccLevel: number) => {
    const owner = seats.find((seat) => seat.character.ccLevel === ccLevel)!.character;
    const ctx = { data, index, settings, seller, owner, obs };
    return planets.flatMap(({ planet, place }, planetRank) =>
      extractionOptions(planet, ctx).map((result) => ({
        result, place, planetRank, trades: tradesOf(result, settings.resetDays),
      })),
    );
  });
  return seats.flatMap((seat) => candidatesAt(seat.character.ccLevel).map((c) => ({ seat, ...c })));
}

/** Whether every planet that could still earn something has a colony, while another like one of
 *  those taken would still find a slot and a market. */
function ranOutOfPlanets(draft: Draft, extraction: Candidate[]): boolean {
  let wanted = false;
  for (const { seat, place, trades } of extraction) {
    if (draft.free(seat) === 0 || draft.refusals(trades).length > 0) continue;
    if (!draft.isTaken(place)) return false;
    wanted = true;
  }
  return wanted;
}

interface Assignment {
  refusals: Refusal[];
  /** Characters who were refused a profitable setup by the share cap. */
  refused: Set<Seat>;
  extractionFull: { unusedSlots: number } | null;
}

/** Fills the draft's free slots with the best single setups that fit. */
function assignSetups(draft: Draft, candidates: Candidate[]): Assignment {
  const profitable = candidates.filter((c) => c.result.profit > 0).sort(byPreference);
  const extraction = profitable.filter((c) => c.place !== null);
  const refusals = new Map<string, Refusal>();
  const refused = new Set<Seat>();
  let extractionFull: Assignment["extractionFull"] = null;

  for (const { seat, result, place, trades } of profitable) {
    // A factory setup repeats until something stops it; an extraction setup stops at its own planet.
    while (draft.free(seat) > 0 && !draft.isTaken(place)) {
      const against = draft.refusals(trades);
      if (against.length > 0) {
        refused.add(seat);
        for (const r of against) refusals.set(r.kind === "noBook" ? `${r.productId}` : `${r.productId}:${r.side}`, r);
        break;
      }
      draft.place(
        seat,
        { characterId: seat.character.id, result, place, chainProductId: null, profit: result.profit },
        trades,
      );
      if (extractionFull === null && ranOutOfPlanets(draft, extraction)) {
        extractionFull = { unusedSlots: draft.freeSlots() };
      }
    }
  }
  return { refusals: [...refusals.values()], refused, extractionFull };
}

/** What a setup buys; empty for extraction. */
function boughtInputs(spec: SetupSpec, index: ProductIndex): number[] {
  if (spec.kind === "extract") return [];
  const inputsOf = (typeId: number) => index.get(typeId)?.recipe?.inputs.map((i) => i.typeId) ?? [];
  const direct = inputsOf(spec.productId);
  return spec.depth === 2 ? direct.flatMap(inputsOf) : direct;
}

/** Setups the plan could have considered but for a missing price. */
function countUnpriced({ data, index, settings, systems }: PlanInput): number {
  const planetTypes = new Set(systems.flatMap((s) => s.planets.map((p) => p.typeId)));
  const lacks = (typeId: number, price: typeof sellPrice) => {
    const product = index.get(typeId);
    return product !== undefined && price(product, settings) === null;
  };
  return listSetups(data).filter(
    (spec) =>
      (spec.planetTypeId === null || planetTypes.has(spec.planetTypeId)) &&
      (lacks(spec.productId, sellPrice) || boughtInputs(spec, index).some((id) => lacks(id, buyPrice))),
  ).length;
}

function warningsFor(input: PlanInput, draft: Draft, done: Assignment): PlanWarning[] {
  const slots = draft.seats.flatMap((seat) => seat.slots);
  const restingOn = (...kinds: Assumption[]) =>
    slots.filter((slot) => slot.result.assumptions.some((a) => kinds.includes(a))).length;
  const warnings: PlanWarning[] = [];

  if (input.systems.length === 0) warnings.push({ kind: "noSystem" });
  if (done.extractionFull) warnings.push({ kind: "extractionFull", ...done.extractionFull });
  const empty = draft.freeSlots();
  if (empty > 0) {
    // A market with no units at all also counts as the cap: the setup would have made a profit.
    const capped = draft.seats.some((seat) => draft.free(seat) > 0 && done.refused.has(seat));
    warnings.push({ kind: "emptySlots", count: empty, reason: capped ? "capReached" : "nothingProfits" });
  }
  warnings.push(...done.refusals);
  const unpriced = countUnpriced(input);
  if (unpriced > 0) warnings.push({ kind: "missingPrice", count: unpriced });
  for (const productId of draft.soldAndBought()) warnings.push({ kind: "sellsAndBuys", productId });
  const rate = restingOn("rate");
  if (rate > 0) warnings.push({ kind: "assumedRate", slots: rate });
  const tax = restingOn("lowsecTax", "highsecTax");
  if (tax > 0) warnings.push({ kind: "assumedTax", slots: tax });
  return warnings;
}

function totalsOf(slots: PlanSlot[]): PlanTotals {
  const sum = (of: (slot: PlanSlot) => number) => slots.reduce((total, slot) => total + of(slot), 0);
  const profitPerDay = sum((s) => s.profit);
  return {
    profitPerDay,
    profitPerMonth: DAYS_PER_MONTH * profitPerDay,
    setupCost: sum((s) => s.result.fit.cost),
    haulInM3: sum((s) => s.result.haulInM3),
    haulOutM3: sum((s) => s.result.haulOutM3),
    workingCapital: sum((s) => s.result.workingCapital),
  };
}

/** Plans with inputs bought in Jita, whatever `settings.inputs` says: own extraction is not built yet. */
export function buildPlan(input: PlanInput): Plan {
  const draft = new Draft(input);
  const candidates = [...factoryCandidates(input, draft.seats), ...extractionCandidates(input, draft.seats)];
  const done = assignSetups(draft, candidates);
  return {
    characters: draft.seats.map((seat) => ({ ...seat, empty: draft.free(seat) })),
    totals: totalsOf(draft.seats.flatMap((seat) => seat.slots)),
    warnings: warningsFor(input, draft, done),
  };
}
