// A small hand-built product tree for the planner tests, with the game's real recipe ratios.
import type { PiTier } from "../../../src/lib/pi/groups.js";
import type {
  PiMarketData, PiPrice, PiProduct, PiRecipe, PiSystem, PlannerCharacter,
} from "../../../src/lib/pi/types.js";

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
    buildings: {},
    pricesAsOf: null,
  };
}

export function plannerCharacter(id: number, name: string, over: Partial<PlannerCharacter> = {}): PlannerCharacter {
  return {
    id, name, ccLevel: 5, planets: 5, customsCodeExpertise: 5, accounting: 5, brokerRelations: 5, ...over,
  };
}

/** A low-sec system with one planet per type given; planet ids are `id * 100 + index`. */
export function lowsecSystem(id: number, planetTypeIds: number[]): PiSystem {
  return {
    id, name: `S${id}`, security: 0.3, jumps: 4, lowsecJumps: 1,
    planets: planetTypeIds.map((typeId, i) => ({ id: id * 100 + i + 1, typeId, index: i + 1 })),
  };
}

/** A product tree the size of the game's: 15 raws and processed goods, 24 refined, 21 specialized
 *  and 8 advanced, with eight planet types of five raws each. Everything is priced. */
export function fullSizeMarket(): PiMarketData {
  const planetTypes = Array.from({ length: 8 }, (_, i) => ({ typeId: 9_001 + i, name: `Type ${i + 1}` }));
  const range = (count: number) => Array.from({ length: count }, (_, i) => i);
  const tiers: PiProduct[] = [
    ...range(15).map((i) => product(1_000 + i, `Raw ${i}`, 0, 0.005, null,
      planetTypes.filter((_, t) => range(5).some((k) => (t * 2 + k) % 15 === i)).map((t) => t.typeId))),
    ...range(15).map((i) => product(2_000 + i, `Processed ${i}`, 1, 0.19, recipe(1800, 20, [[1_000 + i, 3000]]))),
    ...range(24).map((i) => product(3_000 + i, `Refined ${i}`, 2, 0.75,
      recipe(3600, 5, [[2_000 + (i % 15), 40], [2_000 + ((i + 1 + Math.floor(i / 15)) % 15), 40]]))),
    ...range(21).map((i) => product(4_000 + i, `Specialized ${i}`, 3, 3,
      recipe(3600, 3, [[3_000 + i, 10], [3_000 + ((i + 3) % 24), 10]]))),
    ...range(8).map((i) => product(5_000 + i, `Advanced ${i}`, 4, 50,
      recipe(3600, 1, [[4_000 + i, 6], [4_000 + i + 7, 6], [4_000 + i + 13, 6]]))),
  ];
  const base = [5, 400, 11_000, 95_000, 1_900_000];
  const wanted = [0, 20_000_000, 200_000, 5_000, 250];
  // At a 5% cap each processed good feeds one refined factory, so a plan needs extraction too.
  const offered = [0, 1_600_000, 300_000, 7_500, 375];
  const prices = Object.fromEntries(tiers.map((p, i) => {
    const buy = base[p.tier]! * (1 + (i % 7) / 50);
    return [p.typeId, {
      buyPercentile: buy, sellPercentile: buy * 1.05,
      buyVolume: wanted[p.tier]!, sellVolume: offered[p.tier]!,
    }];
  }));
  return { products: withPrices(tiers, prices), planetTypes, buildings: {}, pricesAsOf: null };
}
