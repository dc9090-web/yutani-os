import { describe, expect, it } from "vitest";
import { coloniesPerDay, indexesOf } from "../../../src/lib/pi/colonies/total.js";
import type { PiPrice, PiProduct } from "../../../src/lib/pi/types.js";
import { colony, extractor, HOUR, T0 } from "./fixtures.js";

const price = (buy: number | null, sell: number | null): PiPrice => ({
  buy, sell, buyPercentile: 900, sellPercentile: 901, buyVolume: null, sellVolume: null, buyOrders: null, sellOrders: null,
  jitaAt: "2026-12-20T00:00:00.000Z",
});
const product = (over: Partial<PiProduct> & { typeId: number }): PiProduct => ({
  name: `Type ${over.typeId}`, tier: 0, volume: null, recipe: null, planetTypeIds: [], price: null, ...over,
});
const recipe = { cycleSeconds: 1800, outputQuantity: 20, inputs: [{ typeId: 1, quantity: 3000 }] };
const products = [
  product({ typeId: 1, price: price(2, 3) }),
  product({ typeId: 2, price: price(4, 5) }),
  product({ typeId: 10, tier: 1, recipe }),
];

describe("coloniesPerDay", () => {
  it("is null without colonies", () => {
    expect(coloniesPerDay([], products, T0)).toBeNull();
  });

  it("adds up the colonies' values at the given moment", () => {
    // 170973 units in 72 hours are 56991 a day, sold at 2 and at 4.
    const two = [colony({ extractors: [extractor(1)] }), colony({ planetId: 101, extractors: [extractor(2)] })];
    const total = coloniesPerDay(two, products, T0 + HOUR)!;
    expect(total.perDay).toBeCloseTo(56_991 * 6, 4);
    expect(total.someUnpriced).toBe(false);
    // Every program has ended: nothing is made, and that is known.
    expect(coloniesPerDay(two, products, T0 + 80 * HOUR)).toEqual({ perDay: 0, someUnpriced: false });
  });

  it("is unknown, not zero, when nothing made has a price", () => {
    const unpriced = products.map((p) => ({ ...p, price: null }));
    expect(coloniesPerDay([colony({ extractors: [extractor(1)] })], unpriced, T0)).toEqual({ perDay: null, someUnpriced: true });
  });

  it("adds up what has a price and says some has none", () => {
    const some = products.map((p) => (p.typeId === 2 ? { ...p, price: null } : p));
    const two = [colony({ extractors: [extractor(1)] }), colony({ planetId: 101, extractors: [extractor(2)] })];
    const total = coloniesPerDay(two, some, T0)!;
    expect(total.perDay).toBeCloseTo(56_991 * 2, 4);
    expect(total.someUnpriced).toBe(true);
  });
});

describe("indexesOf", () => {
  it("maps recipe and tier, and the best prices of what has any", () => {
    const { recipes, prices } = indexesOf(products);
    expect(recipes.get(10)).toMatchObject({ typeId: 10, tier: 1, recipe });
    expect(recipes.get(1)).toMatchObject({ tier: 0, recipe: null });
    expect(prices.get(1)).toMatchObject({ buy: 2, sell: 3 });
    expect(prices.get(10)).toBeUndefined();
  });
});
