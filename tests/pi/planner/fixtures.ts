// A small hand-built product tree for the planner tests, with the game's real recipe ratios.
import type { PiTier } from "../../../src/lib/pi/groups.js";
import type { PiMarketData, PiPrice, PiProduct, PiRecipe } from "../../../src/lib/pi/types.js";

export const RA = 11;
export const RB = 12;
export const RC = 13;
export const PA = 21;
export const PB = 22;
export const PC = 23;
export const XAB = 31;
export const XAC = 32;
export const SP2 = 41;

/** Planet type yielding RA and RB. */
export const PLANET_AB = 101;
/** Planet type yielding RC only. */
export const PLANET_C = 102;

function product(
  typeId: number,
  name: string,
  tier: PiTier,
  volume: number,
  recipe: PiRecipe | null,
  planetTypeIds: number[] = [],
): PiProduct {
  return { typeId, name, tier, volume, recipe, planetTypeIds, price: null };
}

function recipe(cycleSeconds: number, outputQuantity: number, inputs: [number, number][]): PiRecipe {
  return {
    cycleSeconds,
    outputQuantity,
    inputs: inputs.map(([typeId, quantity]) => ({ typeId, quantity })),
  };
}

/** Three raws, their processed goods, two refined and one specialized. Every price is null. */
export const PRODUCTS: PiProduct[] = [
  product(RA, "Raw A", 0, 0.005, null, [PLANET_AB]),
  product(RB, "Raw B", 0, 0.005, null, [PLANET_AB]),
  product(RC, "Raw C", 0, 0.005, null, [PLANET_C]),
  product(PA, "Processed A", 1, 0.19, recipe(1800, 20, [[RA, 3000]])),
  product(PB, "Processed B", 1, 0.19, recipe(1800, 20, [[RB, 3000]])),
  product(PC, "Processed C", 1, 0.19, recipe(1800, 20, [[RC, 3000]])),
  product(XAB, "Refined AB", 2, 0.75, recipe(3600, 5, [[PA, 40], [PB, 40]])),
  product(XAC, "Refined AC", 2, 0.75, recipe(3600, 5, [[PA, 40], [PC, 40]])),
  product(SP2, "Specialized", 3, 3, recipe(3600, 3, [[XAB, 10], [XAC, 10]])),
];

const NO_PRICE: PiPrice = {
  sell: null, buy: null, sellPercentile: null, buyPercentile: null,
  sellVolume: null, buyVolume: null, sellOrders: null, buyOrders: null,
  jitaAt: "2026-12-23T10:00:00.000Z",
};

/** A copy of `products` with the given price fields set, by type id; the other fields are null. */
export function withPrices(
  products: PiProduct[],
  prices: Readonly<Record<number, Partial<PiPrice>>>,
): PiProduct[] {
  return products.map((p) => {
    const price = prices[p.typeId];
    return price ? { ...p, price: { ...NO_PRICE, ...price } } : p;
  });
}

/** `products` with the two planet types. */
export function marketData(products: PiProduct[]): PiMarketData {
  return {
    products,
    planetTypes: [
      { typeId: PLANET_AB, name: "Barren" },
      { typeId: PLANET_C, name: "Gas" },
    ],
    pricesAsOf: null,
  };
}
