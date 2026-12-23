// "Make it all yourself": what a product earns when the owner's own extraction planets feed their
// factory planets and only the final product meets the market. Pure and client-safe.
import type { PiMarketData, PiProduct } from "../types.js";
import { exportFee, importFee } from "./fees.js";
import { fitExtraction, fitFactory, type ProductIndex } from "./fit.js";
import {
  assumptionsFor,
  marketFees,
  rawsOn,
  sellPrice,
  type Assumption,
  type Economics,
  type SetupKind,
} from "./setups.js";

export interface ChainStage {
  productId: number;
  via: SetupKind;
  planetTypeId: number | null;
  /** Fractional. */
  planets: number;
  unitsPerDay: number;
}

export interface ChainResult {
  productId: number;
  /** Planets for one final factory planet's output (or one extraction planet's), fractional. */
  planets: number;
  unitsPerDay: number;
  /** ISK per day, whole chain; so are customs, fees and profit. */
  revenue: number;
  customs: number;
  fees: number;
  profit: number;
  profitPerPlanet: number;
  /** One per product, final product first, then by tier descending and type id. */
  stages: ChainStage[];
  assumptions: Assumption[];
}

/** The way of making a product that takes the fewest planets, its inputs' planets included. */
interface Source {
  product: PiProduct;
  via: SetupKind;
  planetTypeId: number | null;
  /** Units per day from one planet making the product itself. */
  outputPerDay: number;
  /** Planets per unit per day, over the whole chain. */
  planets: number;
  /** Customs tax per unit, over the whole chain up to exporting the product. */
  customs: number;
  /** What feeds the planet, in units per unit of product. Empty for extraction. */
  inputs: { source: Source; perUnit: number }[];
}

const ASSUMPTION_ORDER: readonly Assumption[] = ["rate", "lowsecTax", "highsecTax"];

/** A lookup of the best source of each product, or null when it cannot be made from extraction. */
function sourceFinder(
  index: ProductIndex,
  data: PiMarketData,
  extractEco: Economics,
  factoryEco: Economics,
): (productId: number) => Source | null {
  const planets = data.planetTypes.map(({ typeId }) => ({ typeId, raws: rawsOn(data, typeId) }));
  const found = new Map<number, Source | null>();

  const extracted = (product: PiProduct): Source | null => {
    let best: Source | null = null;
    for (const { typeId, raws } of planets) {
      const { rate, resetDays, ccLevel } = extractEco;
      const fit = fitExtraction(index, product.typeId, raws, rate, resetDays * 24, ccLevel);
      if (!fit) continue;
      const outputPerDay = fit.outputPerHour * 24;
      if (best && outputPerDay <= best.outputPerDay) continue;
      best = {
        product,
        via: "extract",
        planetTypeId: typeId,
        outputPerDay,
        planets: 1 / outputPerDay,
        customs: exportFee(product.tier, extractEco.customsRate),
        inputs: [],
      };
    }
    return best;
  };

  const manufactured = (product: PiProduct): Source | null => {
    const { resetDays, ccLevel, customsRate } = factoryEco;
    const fit = fitFactory(index, product.typeId, 1, resetDays * 24, ccLevel);
    if (!fit) return null;
    const outputPerDay = fit.outputPerHour * 24;
    const made: Source = {
      product,
      via: "factory",
      planetTypeId: null,
      outputPerDay,
      planets: 1 / outputPerDay,
      customs: exportFee(product.tier, customsRate),
      inputs: [],
    };
    for (const { typeId, units } of fit.inputsPerHour) {
      const source = sourceOf(typeId);
      if (!source) return null;
      const perUnit = units / fit.outputPerHour;
      made.planets += perUnit * source.planets;
      made.customs += perUnit * (source.customs + importFee(source.product.tier, customsRate));
      made.inputs.push({ source, perUnit });
    }
    return made;
  };

  const sourceOf = (productId: number): Source | null => {
    const known = found.get(productId);
    if (known !== undefined) return known;
    const product = index.get(productId);
    const onSite = product ? extracted(product) : null;
    const factory = product ? manufactured(product) : null;
    const best = factory && (!onSite || factory.planets < onSite.planets) ? factory : onSite;
    found.set(productId, best);
    return best;
  };
  return sourceOf;
}

/** Every product in the chain once, with its planets and units summed over all its uses. */
function stagesOf(final: Source, unitsPerDay: number): ChainStage[] {
  const stages = new Map<number, ChainStage & { tier: number }>();
  const add = (source: Source, units: number) => {
    const { product, via, planetTypeId, outputPerDay, inputs } = source;
    const { typeId: productId, tier } = product;
    const stage = stages.get(productId) ?? {
      productId, via, planetTypeId, planets: 0, unitsPerDay: 0, tier,
    };
    stage.planets += units / outputPerDay;
    stage.unitsPerDay += units;
    stages.set(productId, stage);
    for (const input of inputs) add(input.source, units * input.perUnit);
  };
  add(final, unitsPerDay);
  // The final product has the highest tier, so this puts it first.
  return [...stages.values()]
    .sort((a, b) => b.tier - a.tier || a.productId - b.productId)
    .map(({ tier: _tier, ...stage }) => stage);
}

/**
 * One row per refined, specialized or advanced product whose chain can be completed and whose own
 * price is known, by profit per planet, best first, and how many could be made but have no price.
 * `extractEco` applies to extraction stages and `factoryEco` to factory stages; the sale uses the
 * economics of the final planet's kind.
 */
export function rankChains(
  index: ProductIndex,
  data: PiMarketData,
  extractEco: Economics,
  factoryEco: Economics,
): { chains: ChainResult[]; skippedForPrice: number } {
  const sourceOf = sourceFinder(index, data, extractEco, factoryEco);
  const results: ChainResult[] = [];
  let skippedForPrice = 0;
  for (const product of data.products) {
    if (product.tier < 2) continue;
    const source = sourceOf(product.typeId);
    if (!source) continue;
    const eco = source.via === "factory" ? factoryEco : extractEco;
    const price = sellPrice(product, eco);
    if (price === null) {
      skippedForPrice++;
      continue;
    }

    const unitsPerDay = source.outputPerDay;
    const planets = unitsPerDay * source.planets;
    const revenue = unitsPerDay * price;
    const customs = unitsPerDay * source.customs;
    const fees = marketFees(eco, revenue, 0);
    const profit = revenue - customs - fees;
    const stages = stagesOf(source, unitsPerDay);
    const assumed = new Set(
      stages.flatMap(({ via }) => assumptionsFor(via, via === "factory" ? factoryEco : extractEco)),
    );
    results.push({
      productId: product.typeId,
      planets,
      unitsPerDay,
      revenue,
      customs,
      fees,
      profit,
      profitPerPlanet: profit / planets,
      stages,
      assumptions: ASSUMPTION_ORDER.filter((a) => assumed.has(a)),
    });
  }
  results.sort((a, b) => b.profitPerPlanet - a.profitPerPlanet);
  return { chains: results, skippedForPrice };
}

/** Only the rows of `rankChains`. */
export function evaluateChains(...args: Parameters<typeof rankChains>): ChainResult[] {
  return rankChains(...args).chains;
}
