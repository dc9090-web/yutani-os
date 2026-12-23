// Every sensible way to run one planet, and what each earns per day. Pure and client-safe.
import type { PiMarketData, PiProduct } from "../types.js";
import {
  brokerFee,
  exportFee,
  highsecRate,
  importFee,
  programFactor,
  salesTax,
} from "./fees.js";
import { fitExtraction, fitFactory, indexProducts, type Fit, type ProductIndex } from "./fit.js";
import type { PlannerSettings } from "./settings.js";

export type SetupKind = "extract" | "factory";

export interface SetupSpec {
  /** Stable: "x:<productId>:<planetTypeId>" or "f:<productId>:<depth>". */
  id: string;
  kind: SetupKind;
  productId: number;
  /** extract: the planet type. factory: null. */
  planetTypeId: number | null;
  /** factory only. */
  depth: 1 | 2 | null;
  /** factory for an advanced product: true (Barren or Temperate only). */
  needsHightechPlanet: boolean;
}

export type Assumption = "rate" | "lowsecTax" | "highsecTax";

export interface Economics {
  ccLevel: number;
  resetDays: number;
  selling: "instant" | "orders";
  salesTax: number;
  brokerFee: number;
  /** Customs rate where this setup sits: low-sec for extraction, high-sec for factories. */
  customsRate: number;
  /** Per head per hour at the reset's program length (already scaled). Extraction only. */
  rate: number;
  /** Observed rates per raw resource, per head per hour at the reset's program length. A raw
   *  resource listed here uses this in place of `rate`. For one planet's setups: chains, which
   *  belong to no planet, do not read it. */
  rateByRaw?: ReadonlyMap<number, number>;
  /** Which of the inputs above are assumed rather than observed. */
  assumed: Assumption[];
}

/** Money is ISK per day unless named otherwise. */
export interface SetupResult {
  spec: SetupSpec;
  fit: Fit;
  outputPerDay: number;
  inputsPerDay: { typeId: number; units: number }[];
  revenue: number;
  inputCost: number;
  importTax: number;
  exportTax: number;
  fees: number;
  profit: number;
  /** m³ per reset. */
  haulInM3: number;
  /** m³ per reset. */
  haulOutM3: number;
  /** Input cost for one reset. */
  workingCapital: number;
  assumptions: Assumption[];
}

const APPLIES_TO: Readonly<Record<Assumption, SetupKind>> = {
  rate: "extract",
  lowsecTax: "extract",
  highsecTax: "factory",
};

/** The assumptions behind `eco` that matter to a setup of this kind. */
export function assumptionsFor(kind: SetupKind, eco: Economics): Assumption[] {
  return eco.assumed.filter((a) => APPLIES_TO[a] === kind);
}

/** The raw resources a planet type yields. */
export function rawsOn(data: PiMarketData, planetTypeId: number): Set<number> {
  return new Set(
    data.products.filter((p) => p.planetTypeIds.includes(planetTypeId)).map((p) => p.typeId),
  );
}

/** What one unit sells for in this selling mode, or null when that price is missing. */
export function sellPrice(product: PiProduct, eco: Pick<Economics, "selling">): number | null {
  const price = product.price;
  return (eco.selling === "instant" ? price?.buyPercentile : price?.sellPercentile) ?? null;
}

/** What one unit costs to buy in this selling mode, or null when that price is missing. */
export function buyPrice(product: PiProduct, eco: Pick<Economics, "selling">): number | null {
  const price = product.price;
  return (eco.selling === "instant" ? price?.sellPercentile : price?.buyPercentile) ?? null;
}

/** Sales tax, plus broker fees on both sides when trading through orders. */
export function marketFees(eco: Economics, revenue: number, inputCost: number): number {
  if (eco.selling === "instant") return eco.salesTax * revenue;
  return (eco.brokerFee + eco.salesTax) * revenue + eco.brokerFee * inputCost;
}

/** Whether a planet with these raws can make the product alone. */
function canExtract(index: ProductIndex, product: PiProduct, raws: ReadonlySet<number>): boolean {
  const { tier, recipe } = product;
  if (!recipe || (tier !== 1 && tier !== 2)) return false;
  return recipe.inputs.every(({ typeId }) => {
    if (tier === 1) return raws.has(typeId);
    const input = index.get(typeId);
    return input?.tier === 1 && canExtract(index, input, raws);
  });
}

export function listSetups(data: PiMarketData): SetupSpec[] {
  const index = indexProducts(data.products);
  const specs: SetupSpec[] = [];

  for (const { typeId: planetTypeId } of data.planetTypes) {
    const raws = rawsOn(data, planetTypeId);
    for (const product of data.products) {
      if (!canExtract(index, product, raws)) continue;
      specs.push({
        id: `x:${product.typeId}:${planetTypeId}`,
        kind: "extract",
        productId: product.typeId,
        planetTypeId,
        depth: null,
        needsHightechPlanet: false,
      });
    }
  }

  for (const { typeId, tier } of data.products) {
    if (tier < 2) continue;
    for (const depth of tier === 3 ? ([1, 2] as const) : ([1] as const)) {
      specs.push({
        id: `f:${typeId}:${depth}`,
        kind: "factory",
        productId: typeId,
        planetTypeId: null,
        depth,
        needsHightechPlanet: tier === 4,
      });
    }
  }
  return specs;
}

function fitFor(
  spec: SetupSpec,
  index: ProductIndex,
  data: PiMarketData,
  eco: Economics,
): Fit | null {
  if (spec.kind === "extract") {
    if (spec.planetTypeId === null) return null;
    const raws = rawsOn(data, spec.planetTypeId);
    const rateOf = (rawId: number) => eco.rateByRaw?.get(rawId) ?? eco.rate;
    return fitExtraction(index, spec.productId, raws, rateOf, eco.resetDays * 24, eco.ccLevel);
  }
  if (spec.depth === null) return null;
  return fitFactory(index, spec.productId, spec.depth, eco.resetDays * 24, eco.ccLevel);
}

/** The assumptions a setup rests on: not the rate once every raw it extracts has an observed one. */
function assumptionsOf(kind: SetupKind, fit: Fit, eco: Economics): Assumption[] {
  const observed =
    fit.headsByRaw.length > 0 && fit.headsByRaw.every(({ typeId }) => eco.rateByRaw?.has(typeId));
  return assumptionsFor(kind, eco).filter((a) => a !== "rate" || !observed);
}

/** Null when nothing fits the command center or a price the profit needs is missing. */
export function evaluateSetup(
  spec: SetupSpec,
  index: ProductIndex,
  data: PiMarketData,
  eco: Economics,
): SetupResult | null {
  const product = index.get(spec.productId);
  if (!product) return null;
  const price = sellPrice(product, eco);
  if (price === null) return null;
  const fit = fitFor(spec, index, data, eco);
  if (!fit) return null;

  const outputPerDay = fit.outputPerHour * 24;
  const inputsPerDay = fit.inputsPerHour.map(({ typeId, units }) => ({
    typeId,
    units: units * 24,
  }));

  let inputCost = 0;
  let importTax = 0;
  let inputM3 = 0;
  for (const { typeId, units } of inputsPerDay) {
    const input = index.get(typeId);
    const cost = input && buyPrice(input, eco);
    if (input === undefined || cost == null) return null;
    inputCost += units * cost;
    importTax += units * importFee(input.tier, eco.customsRate);
    inputM3 += units * (input.volume ?? 0);
  }

  const revenue = outputPerDay * price;
  const exportTax = outputPerDay * exportFee(product.tier, eco.customsRate);
  const fees = marketFees(eco, revenue, inputCost);
  return {
    spec,
    fit,
    outputPerDay,
    inputsPerDay,
    revenue,
    inputCost,
    importTax,
    exportTax,
    fees,
    profit: revenue - inputCost - importTax - exportTax - fees,
    haulInM3: inputM3 * eco.resetDays,
    haulOutM3: outputPerDay * (product.volume ?? 0) * eco.resetDays,
    workingCapital: inputCost * eco.resetDays,
    assumptions: assumptionsOf(spec.kind, fit, eco),
  };
}

/** The assumed extraction rate per head per hour at the reset's program length. */
export function extractionRate(settings: Pick<PlannerSettings, "lowsecRate" | "resetDays">): number {
  return settings.lowsecRate * programFactor(settings.resetDays);
}

/** The economics of a kind of setup from the settings, the seller's skills and the planet's owner. */
export function economicsFor(
  kind: SetupKind,
  settings: PlannerSettings,
  seller: { accounting: number; brokerRelations: number },
  owner: { ccLevel: number; customsCodeExpertise: number },
): Economics {
  const extracting = kind === "extract";
  return {
    ccLevel: owner.ccLevel,
    resetDays: settings.resetDays,
    selling: settings.selling,
    salesTax: salesTax(seller.accounting),
    brokerFee: brokerFee(seller.brokerRelations),
    customsRate: extracting
      ? settings.lowsecTax
      : highsecRate(owner.customsCodeExpertise, settings.highsecOwnerTax),
    rate: extractionRate(settings),
    assumed: extracting ? ["rate", "lowsecTax"] : ["highsecTax"],
  };
}
