// Fits buildings onto a command center: the counts that maximise a planet's output. Pure and
// client-safe.
//
// Every stage of a planet (heads on a raw, facilities making a product) can be expressed as "units
// of the final product per hour that one of these supports", so output is the smallest of
// count × capacity over the stages, capped by what the launchpads and storage hold for one reset: a
// factory's inputs, an extraction planet's output. The best output is therefore always some stage's
// count × capacity, or the storage cap itself. For each choice of launchpads and storage the search
// walks those output levels and gives every stage the fewest buildings that reach the level. Fewer
// buildings of a stage never use more power, CPU or ISK, so this finds the same optimum as trying
// every combination of counts.
import type { PiProduct, PiRecipe } from "../types.js";
import type { PiTier } from "../groups.js";
import {
  BUILDING,
  COMMAND_CENTER,
  COMMAND_CENTER_COST,
  LINK_RESERVE,
  MAX_HEADS_PER_ECU,
  UPGRADE_COST,
} from "./rules.js";

export interface Buildings {
  ecus: number;
  heads: number;
  basic: number;
  advanced: number;
  hightech: number;
  launchpads: number;
  storage: number;
}

export interface Fit {
  buildings: Buildings;
  /** MW used, including the link reserve. */
  power: number;
  /** tf used, including the link reserve. */
  cpu: number;
  /** Units of the setup's product per hour, after part-time running. */
  outputPerHour: number;
  /** Units of each bought input per hour, by type id. Empty for extraction. */
  inputsPerHour: { typeId: number; units: number }[];
  /** Heads assigned to each raw resource, by type id. Empty for factories. */
  headsByRaw: { typeId: number; heads: number }[];
  /** Facilities by what they make, the final product first, then its inputs in recipe order. Empty when nothing is processed. */
  facilities: { typeId: number; kind: Facility; count: number }[];
  /** ISK for the command center, its upgrades to the level fitted for, and the buildings. */
  cost: number;
}

export type ProductIndex = ReadonlyMap<number, PiProduct>;

type Facility = "basic" | "advanced" | "hightech";
type WithRecipe = PiProduct & { recipe: PiRecipe };

/** One step of the chain on the planet. */
interface Stage {
  /** The facility that runs it and what it makes, or the raw resource its extractor heads are on. */
  runs: { kind: Facility; typeId: number } | { rawId: number };
  /** Units of the final product per hour that one facility (or head) supports. */
  capacity: number;
}

/** A choice of launchpads and storage, and the output per hour its room for one reset allows. */
interface Hub {
  launchpads: number;
  storage: number;
  maxOutput: number;
}

/** Outputs closer than this fraction of each other are a tie; it only absorbs rounding. */
const EPSILON = 1e-9;

const FACILITY: Readonly<Record<PiTier, Facility | null>> = {
  0: null,
  1: "basic",
  2: "advanced",
  3: "advanced",
  4: "hightech",
};

const BUILDING_KEYS = [
  ["ecus", "ecu"],
  ["heads", "head"],
  ["basic", "basic"],
  ["advanced", "advanced"],
  ["hightech", "hightech"],
  ["launchpads", "launchpad"],
  ["storage", "storage"],
] as const;

const NO_BUILDINGS: Readonly<Buildings> = {
  ecus: 0,
  heads: 0,
  basic: 0,
  advanced: 0,
  hightech: 0,
  launchpads: 0,
  storage: 0,
};

export function indexProducts(products: PiProduct[]): ProductIndex {
  return new Map(products.map((p) => [p.typeId, p]));
}

/** Every building except extractor heads, which are part of their control unit. */
export function buildingCount(b: Buildings): number {
  return b.ecus + b.basic + b.advanced + b.hightech + b.launchpads + b.storage;
}

function total(b: Buildings, field: "power" | "cpu" | "cost"): number {
  return BUILDING_KEYS.reduce((sum, [key, spec]) => sum + b[key] * BUILDING[spec][field], 0);
}

function powerUsed(b: Buildings): number {
  return total(b, "power") + LINK_RESERVE.power + LINK_RESERVE.powerPerBuilding * buildingCount(b);
}

function cpuUsed(b: Buildings): number {
  return total(b, "cpu") + LINK_RESERVE.cpu + LINK_RESERVE.cpuPerBuilding * buildingCount(b);
}

export function withinBudget(b: Buildings, ccLevel: number): boolean {
  const budget = COMMAND_CENTER[ccLevel];
  return budget !== undefined && powerUsed(b) <= budget.power && cpuUsed(b) <= budget.cpu;
}

function setupCost(b: Buildings, ccLevel: number): number {
  const upgrades = UPGRADE_COST.slice(0, ccLevel).reduce((sum, cost) => sum + cost, 0);
  return COMMAND_CENTER_COST + upgrades + total(b, "cost");
}

/** Units one facility makes per hour, running all the time. */
function outputCapacity(recipe: PiRecipe): number {
  return (recipe.outputQuantity * 3600) / recipe.cycleSeconds;
}

/** The product if it is known, of this tier, and has a recipe. */
function made(index: ProductIndex, typeId: number, tier: PiTier): WithRecipe | null {
  const product = index.get(typeId);
  return product?.recipe && product.tier === tier ? (product as WithRecipe) : null;
}

function addTo(totals: Map<number, number>, typeId: number, amount: number): void {
  totals.set(typeId, (totals.get(typeId) ?? 0) + amount);
}

/** The fewest of a stage that support `output`. */
function countFor(stage: Stage, output: number): number {
  return Math.max(1, Math.ceil((output / stage.capacity) * (1 - EPSILON)));
}

function buildingsFor(stages: Stage[], counts: number[], hub: Hub): Buildings {
  const b = { ...NO_BUILDINGS, launchpads: hub.launchpads, storage: hub.storage };
  stages.forEach(({ runs }, i) => {
    const count = counts[i]!;
    if ("kind" in runs) {
      b[runs.kind] += count;
    } else {
      b.heads += count;
      b.ecus += Math.ceil(count / MAX_HEADS_PER_ECU);
    }
  });
  return b;
}

interface Candidate {
  buildings: Buildings;
  counts: number[];
  output: number;
  cost: number;
}

/** Higher output, then lower cost, then fewer buildings. False on a full tie. */
function isBetter(a: Candidate, b: Candidate): boolean {
  if (Math.abs(a.output - b.output) > EPSILON * Math.max(a.output, b.output)) {
    return a.output > b.output;
  }
  if (a.cost !== b.cost) return a.cost < b.cost;
  return buildingCount(a.buildings) < buildingCount(b.buildings);
}

/**
 * The best candidate over all hubs and output levels, or null when none is within budget. On a
 * full tie the first found stays. The order is: hubs as given (fewest launchpads, then fewest
 * storage facilities); within a hub the storage cap, then each stage in the order given, by rising
 * count.
 *
 * Once a hub has more room than the budget can use, every hub with at least as many launchpads and
 * storage facilities is skipped: it leaves less for the stages, costs more and gains nothing.
 */
function bestCandidate(stages: Stage[], hubs: Hub[], ccLevel: number): Candidate | null {
  let best: Candidate | null = null;
  const roomy: Hub[] = [];

  /** Weighs the cheapest way to reach `target`; false when it is over budget. */
  const consider = (hub: Hub, target: number): boolean => {
    const counts = stages.map((stage) => countFor(stage, target));
    const buildings = buildingsFor(stages, counts, hub);
    if (!withinBudget(buildings, ccLevel)) return false;
    const candidate: Candidate = {
      buildings,
      counts,
      output: Math.min(hub.maxOutput, ...stages.map((s, i) => counts[i]! * s.capacity)),
      cost: setupCost(buildings, ccLevel),
    };
    if (!best || isBetter(candidate, best)) best = candidate;
    return true;
  };

  for (const hub of hubs) {
    if (roomy.some((r) => hub.launchpads >= r.launchpads && hub.storage >= r.storage)) continue;
    if (!Number.isFinite(hub.maxOutput) || !consider(hub, hub.maxOutput)) roomy.push(hub);
    for (const stage of stages) {
      // Needs only grow with the target, so the first one over budget ends the walk.
      for (let n = 1; n * stage.capacity <= hub.maxOutput; n++) {
        if (!consider(hub, n * stage.capacity)) break;
      }
    }
  }
  return best;
}

function toFit(
  candidate: Candidate,
  stages: Stage[],
  inputsPerUnit: ReadonlyMap<number, number>,
): Fit {
  const { buildings, counts, output, cost } = candidate;
  return {
    buildings,
    power: powerUsed(buildings),
    cpu: cpuUsed(buildings),
    outputPerHour: output,
    inputsPerHour: [...inputsPerUnit]
      .map(([typeId, perUnit]) => ({ typeId, units: output * perUnit }))
      .sort((a, b) => a.typeId - b.typeId),
    headsByRaw: stages
      .flatMap(({ runs }, i) =>
        "kind" in runs ? [] : [{ typeId: runs.rawId, heads: counts[i]! }],
      )
      .sort((a, b) => a.typeId - b.typeId),
    facilities: stages.flatMap(({ runs }, i) => ("kind" in runs ? [{ ...runs, count: counts[i]! }] : [])),
    cost,
  };
}

/**
 * Every launchpad and storage count within budget, fewest launchpads first, then fewest storage.
 * `m3PerUnit` is what must be held for each unit of the final product.
 */
function listHubs(m3PerUnit: number, resetHours: number, ccLevel: number): Hub[] {
  const hubs: Hub[] = [];
  const fits = (launchpads: number, storage: number) =>
    withinBudget({ ...NO_BUILDINGS, launchpads, storage }, ccLevel);
  for (let launchpads = 1; fits(launchpads, 0); launchpads++) {
    for (let storage = 0; fits(launchpads, storage); storage++) {
      const m3 =
        launchpads * BUILDING.launchpad.capacity! + storage * BUILDING.storage.capacity!;
      hubs.push({ launchpads, storage, maxOutput: m3 / (m3PerUnit * resetHours) });
    }
  }
  return hubs;
}

/**
 * Extract and process on one planet. `productId` is a processed product, or a refined one whose
 * inputs' raws are all in `rawIds`. The rate is per head per hour, one for all raws or looked up
 * per raw. One reset's output must fit in the launchpads and storage, so output is capped by what
 * they hold. Null when the product is neither, when the recipe data, the product's volume or a rate
 * is missing, or when nothing fits the command center.
 */
export function fitExtraction(
  index: ProductIndex,
  productId: number,
  rawIds: ReadonlySet<number>,
  ratePerHeadHour: number | ((rawId: number) => number),
  resetHours: number,
  ccLevel: number,
): Fit | null {
  const volume = index.get(productId)?.volume;
  if (volume == null || !(resetHours > 0)) return null;
  const rateOf = typeof ratePerHeadHour === "number" ? () => ratePerHeadHour : ratePerHeadHour;
  const stages: Stage[] = [];
  const processed: { product: WithRecipe; perUnit: number }[] = [];

  const refined = made(index, productId, 2);
  if (refined) {
    stages.push({ runs: { kind: "advanced", typeId: productId }, capacity: outputCapacity(refined.recipe) });
    for (const input of refined.recipe.inputs) {
      const product = made(index, input.typeId, 1);
      if (!product) return null;
      processed.push({ product, perUnit: input.quantity / refined.recipe.outputQuantity });
    }
  } else {
    const product = made(index, productId, 1);
    if (!product) return null;
    processed.push({ product, perUnit: 1 });
  }

  const rawPerUnit = new Map<number, number>();
  for (const { product, perUnit } of processed) {
    const { recipe } = product;
    stages.push({ runs: { kind: "basic", typeId: product.typeId }, capacity: outputCapacity(recipe) / perUnit });
    for (const raw of recipe.inputs) {
      if (!index.has(raw.typeId) || !rawIds.has(raw.typeId)) return null;
      addTo(rawPerUnit, raw.typeId, (perUnit * raw.quantity) / recipe.outputQuantity);
    }
  }
  for (const [rawId, perUnit] of rawPerUnit) {
    const rate = rateOf(rawId);
    if (!(rate > 0)) return null;
    stages.push({ runs: { rawId }, capacity: rate / perUnit });
  }

  const best = bestCandidate(stages, listHubs(volume, resetHours, ccLevel), ccLevel);
  return best && toFit(best, stages, new Map());
}

/**
 * Import inputs, run one reset, export. Depth 1 takes inputs as the recipe names them; depth 2
 * makes a specialized product from processed goods. The inputs for the whole reset must fit in the
 * launchpads and storage, so output is capped by what they hold. Null when the depth or product
 * does not apply, when an input or its volume is unknown, or when nothing fits the command center.
 */
export function fitFactory(
  index: ProductIndex,
  productId: number,
  depth: 1 | 2,
  resetHours: number,
  ccLevel: number,
): Fit | null {
  const product = index.get(productId);
  if (!product?.recipe || product.tier < 2 || !(resetHours > 0)) return null;
  if (depth === 2 && product.tier !== 3) return null;

  const { recipe } = product;
  const stages: Stage[] = [
    { runs: { kind: FACILITY[product.tier]!, typeId: productId }, capacity: outputCapacity(recipe) },
  ];
  /** Units bought per unit of the final product. */
  const bought = new Map<number, number>();
  for (const input of recipe.inputs) {
    const perUnit = input.quantity / recipe.outputQuantity;
    if (depth === 1) {
      addTo(bought, input.typeId, perUnit);
      continue;
    }
    const refined = made(index, input.typeId, 2);
    if (!refined) return null;
    stages.push({
      runs: { kind: "advanced", typeId: refined.typeId },
      capacity: outputCapacity(refined.recipe) / perUnit,
    });
    for (const { typeId, quantity } of refined.recipe.inputs) {
      addTo(bought, typeId, (perUnit * quantity) / refined.recipe.outputQuantity);
    }
  }

  let inputM3PerUnit = 0;
  for (const [typeId, perUnit] of bought) {
    const volume = index.get(typeId)?.volume;
    if (volume == null) return null;
    inputM3PerUnit += perUnit * volume;
  }

  const best = bestCandidate(stages, listHubs(inputM3PerUnit, resetHours, ccLevel), ccLevel);
  return best && toFit(best, stages, bought);
}
