import { describe, expect, it } from "vitest";
import { evaluateChains, rankChains } from "../../../src/lib/pi/planner/chains.js";
import { indexProducts } from "../../../src/lib/pi/planner/fit.js";
import type { Economics } from "../../../src/lib/pi/planner/setups.js";
import type { PiProduct } from "../../../src/lib/pi/types.js";
import {
  marketData, PA, PB, PC, PLANET_AB, PLANET_C, PRODUCTS, SP2, withPrices, XAB, XAC,
} from "./fixtures.js";

// Only final products are priced: a chain buys nothing.
const priced = withPrices(PRODUCTS, {
  [XAB]: { sellPercentile: 11_700, buyPercentile: 11_000 },
  [XAC]: { sellPercentile: 11_700, buyPercentile: 11_000 },
  [SP2]: { sellPercentile: 110_000, buyPercentile: 100_000 },
});

const factoryEco: Economics = {
  ccLevel: 5, resetDays: 3, selling: "instant", salesTax: 0.03375, brokerFee: 0.015,
  customsRate: 0.15, rate: 1500, assumed: ["highsecTax"],
};
const extractEco: Economics = { ...factoryEco, customsRate: 0.1, assumed: ["rate", "lowsecTax"] };

function chains(
  over: { products?: PiProduct[]; extract?: Partial<Economics>; factory?: Partial<Economics> } = {},
) {
  const products = over.products ?? priced;
  return evaluateChains(
    indexProducts(products),
    marketData(products),
    { ...extractEco, ...over.extract },
    { ...factoryEco, ...over.factory },
  );
}

function chainFor(productId: number, over: Parameters<typeof chains>[0] = {}) {
  return chains(over).find((c) => c.productId === productId);
}

describe("evaluateChains", () => {
  it("feeds a refined factory from extraction planets when that takes fewer planets", () => {
    // On site: 8.75 an hour = 210 a day, 1/210 planets per unit.
    // Factory: 2,640 a day from 42,240 processed at 3,840 a planet: 1 + 11 planets, 1/220 per unit.
    const c = chainFor(XAB)!;
    expect(c.unitsPerDay).toBe(2640);
    expect(c.planets).toBeCloseTo(12, 10);
    expect(c.revenue).toBe(29_040_000);
    // 42,240 × (40 export + 30 import) + 2,640 × 1,080 export
    expect(c.customs).toBeCloseTo(5_808_000, 5);
    expect(c.fees).toBeCloseTo(980_100, 6);
    expect(c.profit).toBeCloseTo(22_251_900, 5);
    expect(c.profitPerPlanet).toBeCloseTo(1_854_325, 5);
    expect(c.assumptions).toEqual(["rate", "lowsecTax", "highsecTax"]);
    expect(c.stages.map((s) => [s.productId, s.via, s.planetTypeId])).toEqual([
      [XAB, "factory", null], [PA, "extract", PLANET_AB], [PB, "extract", PLANET_AB],
    ]);
  });

  it("extracts and refines on one planet when that takes fewer", () => {
    // A level 1 factory holds a launchpad and 5 facilities (CPU): 600 a day,
    // 1/600 + 16/3,840 = 0.0058 planets per unit against 1/210 = 0.0048.
    // The market side comes from the extraction economics: orders, at 11,700.
    const c = chainFor(XAB, { extract: { selling: "orders" }, factory: { ccLevel: 1 } })!;
    expect(c.unitsPerDay).toBeCloseTo(210, 8);
    expect(c.planets).toBeCloseTo(1, 10);
    expect(c.revenue).toBeCloseTo(2_457_000, 5);
    expect(c.customs).toBeCloseTo(151_200, 5); // 210 × 720, exported once
    expect(c.fees).toBeCloseTo(119_778.75, 5); // 4.875%
    expect(c.profit).toBeCloseTo(2_186_021.25, 5);
    expect(c.profitPerPlanet).toBeCloseTo(2_186_021.25, 5);
    expect(c.assumptions).toEqual(["rate", "lowsecTax"]);
    expect(c.stages).toHaveLength(1);
    expect(c.stages[0]).toMatchObject({
      productId: XAB, via: "extract", planetTypeId: PLANET_AB,
    });
  });

  it("follows a specialized product down to its extraction planets", () => {
    // 22 facilities × 3 × 24 = 1,584 a day; 5,280 of each refined; 84,480 PA (feeding both),
    // 42,240 PB and 42,240 PC.
    const c = chainFor(SP2)!;
    const expected = [
      { productId: SP2, via: "factory", planetTypeId: null, planets: 1, unitsPerDay: 1584 },
      { productId: XAB, via: "factory", planetTypeId: null, planets: 2, unitsPerDay: 5280 },
      { productId: XAC, via: "factory", planetTypeId: null, planets: 2, unitsPerDay: 5280 },
      { productId: PA, via: "extract", planetTypeId: PLANET_AB, planets: 22, unitsPerDay: 84_480 },
      { productId: PB, via: "extract", planetTypeId: PLANET_AB, planets: 11, unitsPerDay: 42_240 },
      { productId: PC, via: "extract", planetTypeId: PLANET_C, planets: 11, unitsPerDay: 42_240 },
    ];
    expect(c.stages).toHaveLength(expected.length);
    expected.forEach(({ planets, unitsPerDay, ...rest }, i) => {
      expect(c.stages[i]).toMatchObject(rest);
      expect(c.stages[i]!.planets).toBeCloseTo(planets, 8);
      expect(c.stages[i]!.unitsPerDay).toBeCloseTo(unitsPerDay, 6);
    });
    expect(c.planets).toBeCloseTo(49, 8);
    expect(c.stages.reduce((sum, s) => sum + s.planets, 0)).toBeCloseTo(c.planets, 8);
    // SP2 export 9,000; refined export 1,080 + import 540; processed export 40 + import 30.
    const customs = 1584 * 9_000 + 2 * 5280 * (1_080 + 540) + 168_960 * (40 + 30);
    expect(customs).toBe(43_190_400);
    expect(c.customs).toBeCloseTo(customs, 4);
    expect(c.revenue).toBe(158_400_000);
    expect(c.profit).toBeCloseTo(158_400_000 - 43_190_400 - 5_346_000, 4);
  });

  it("charges the broker fee on the sale alone when using orders", () => {
    const c = chainFor(XAB, { factory: { selling: "orders" } })!;
    expect(c.revenue).toBe(30_888_000);
    expect(c.fees).toBeCloseTo(1_505_790, 6);
  });

  it("has rows for refined products and up, best profit per planet first", () => {
    const rows = chains();
    expect(rows.map((c) => c.productId).sort()).toEqual([XAB, XAC, SP2]);
    const perPlanet = rows.map((c) => c.profitPerPlanet);
    expect(perPlanet).toEqual([...perPlanet].sort((a, b) => b - a));
    expect(rows[0]!.productId).toBe(SP2);
  });

  it("leaves out a product whose own price is missing, not what is made from it", () => {
    const products = priced.map((p) => (p.typeId === XAB ? { ...p, price: null } : p));
    expect(chainFor(XAB, { products })).toBeUndefined();
    expect(chainFor(SP2, { products })).toBeDefined();
  });

  it("leaves out a chain that cannot be completed", () => {
    // No planet type yields RC, so there is no PC, XAC or SP2.
    const products = priced.map((p) =>
      p.planetTypeIds.includes(PLANET_C) ? { ...p, planetTypeIds: [] } : p,
    );
    expect(chains({ products }).map((c) => c.productId)).toEqual([XAB]);
  });
});

describe("rankChains", () => {
  const rank = (products: PiProduct[]) => rankChains(indexProducts(products), marketData(products), extractEco, factoryEco);

  it("counts the products that can be made but have no price to sell at", () => {
    expect(rank(priced)).toEqual({ chains: chains(), skippedForPrice: 0 });
    const unpriced = priced.map((p) => (p.typeId === XAC ? { ...p, price: null } : p));
    const r = rank(unpriced);
    expect(r.skippedForPrice).toBe(1);
    expect(r.chains.map((c) => c.productId).sort()).toEqual([XAB, SP2]);
  });

  it("does not count a product that extraction cannot supply", () => {
    // Without a planet for Raw C, neither Refined AC nor Specialized can be made at all.
    const noC = PRODUCTS.map((p) => ({ ...p, planetTypeIds: p.planetTypeIds.filter((id) => id !== PLANET_C) }));
    expect(rank(noC)).toEqual({ chains: [], skippedForPrice: 1 });
  });
});
