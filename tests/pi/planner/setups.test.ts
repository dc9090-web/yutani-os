import { describe, expect, it } from "vitest";
import { indexProducts } from "../../../src/lib/pi/planner/fit.js";
import { DEFAULT_SETTINGS } from "../../../src/lib/pi/planner/settings.js";
import {
  economicsFor,
  evaluateSetup,
  listSetups,
  type Economics,
  type SetupSpec,
} from "../../../src/lib/pi/planner/setups.js";
import type { PiProduct } from "../../../src/lib/pi/types.js";
import {
  marketData, PA, PB, PC, PLANET_AB, PLANET_C, PRODUCTS, RA, RB, SP2, withPrices, XAB, XAC,
} from "./fixtures.js";

const PRICES = {
  [PA]: { sellPercentile: 450, buyPercentile: 400 },
  [PB]: { sellPercentile: 450, buyPercentile: 400 },
  [XAB]: { sellPercentile: 11_700, buyPercentile: 11_000 },
};
const priced = withPrices(PRODUCTS, PRICES);

const eco: Economics = {
  ccLevel: 5, resetDays: 3, selling: "instant", salesTax: 0.03375, brokerFee: 0.015,
  customsRate: 0.15, rate: 1500, assumed: ["highsecTax"],
};
const extractEco: Economics = { ...eco, customsRate: 0.1, assumed: ["rate", "lowsecTax"] };

function factorySpec(productId: number, depth: 1 | 2): SetupSpec {
  return {
    id: `f:${productId}:${depth}`, kind: "factory", productId, planetTypeId: null, depth,
    needsHightechPlanet: false,
  };
}

function extractSpec(productId: number, planetTypeId: number): SetupSpec {
  return {
    id: `x:${productId}:${planetTypeId}`, kind: "extract", productId, planetTypeId, depth: null,
    needsHightechPlanet: false,
  };
}

function evaluate(spec: SetupSpec, over: Partial<Economics> = {}, products: PiProduct[] = priced) {
  const base = spec.kind === "extract" ? extractEco : eco;
  return evaluateSetup(spec, indexProducts(products), marketData(products), { ...base, ...over });
}

describe("evaluateSetup, factory", () => {
  it("matches the refined factory worked out by hand, selling instantly", () => {
    const r = evaluate(factorySpec(XAB, 1))!;
    expect(r.outputPerDay).toBe(2640);
    expect(r.inputsPerDay).toEqual([{ typeId: PA, units: 21_120 }, { typeId: PB, units: 21_120 }]);
    expect(r.revenue).toBe(29_040_000);
    expect(r.inputCost).toBe(19_008_000);
    expect(r.importTax).toBeCloseTo(1_267_200, 6);
    expect(r.exportTax).toBeCloseTo(2_851_200, 6);
    expect(r.fees).toBeCloseTo(980_100, 6);
    expect(r.profit).toBeCloseTo(4_933_500, 6);
    expect(r.haulInM3).toBeCloseTo(24_076.8, 6);
    expect(r.haulOutM3).toBeCloseTo(5_940, 6);
    expect(r.workingCapital).toBeCloseTo(57_024_000, 6);
    expect(r.assumptions).toEqual(["highsecTax"]);
  });

  it("swaps the price sides and adds broker fees when using orders", () => {
    const o = evaluate(factorySpec(XAB, 1), { selling: "orders" })!;
    expect(o.revenue).toBe(30_888_000);
    expect(o.inputCost).toBe(16_896_000);
    expect(o.fees).toBeCloseTo(1_759_230, 6);
    expect(o.profit).toBeCloseTo(8_114_370, 6);
  });

  it("is null when a price it needs is missing, never a zero", () => {
    const noBuyers = withPrices(PRODUCTS, { ...PRICES, [XAB]: { sellPercentile: 11_700 } });
    expect(evaluate(factorySpec(XAB, 1), {}, noBuyers)).toBeNull();
    expect(evaluate(factorySpec(XAB, 1), { selling: "orders" }, noBuyers)).not.toBeNull();

    const unpricedInput = priced.map((p) => (p.typeId === PA ? { ...p, price: null } : p));
    expect(evaluate(factorySpec(XAB, 1), {}, unpricedInput)).toBeNull();
    expect(evaluate(factorySpec(XAB, 1), { selling: "orders" }, unpricedInput)).toBeNull();
  });

  it("reports a loss as a negative profit", () => {
    const cheap = withPrices(PRODUCTS, { ...PRICES, [XAB]: { buyPercentile: 5_000 } });
    // 13,200,000 − 19,008,000 − 1,267,200 − 2,851,200 − 445,500
    expect(evaluate(factorySpec(XAB, 1), {}, cheap)!.profit).toBeCloseTo(-10_371_900, 6);
  });

  it("hauls a product of unknown volume as 0 m³", () => {
    const unknown = priced.map((p) => (p.typeId === XAB ? { ...p, volume: null } : p));
    expect(evaluate(factorySpec(XAB, 1), {}, unknown)!.haulOutM3).toBe(0);
  });

  it("is null when nothing fits the command center", () => {
    expect(evaluate(factorySpec(XAB, 1), { ccLevel: 0 })).toBeNull();
  });
});

describe("evaluateSetup, extraction", () => {
  it("matches the processed product worked out by hand", () => {
    const r = evaluate(extractSpec(PA, PLANET_AB))!;
    expect(r.outputPerDay).toBe(3840);
    expect(r.inputsPerDay).toEqual([]);
    expect(r.revenue).toBe(1_536_000);
    expect(r.inputCost).toBe(0);
    expect(r.importTax).toBe(0);
    expect(r.exportTax).toBeCloseTo(153_600, 6);
    expect(r.fees).toBeCloseTo(51_840, 6);
    expect(r.profit).toBeCloseTo(1_330_560, 6);
    expect(r.haulInM3).toBe(0);
    expect(r.workingCapital).toBe(0);
    expect(r.assumptions).toEqual(["rate", "lowsecTax"]);
  });

  it("is null on a planet type without the raw", () => {
    expect(evaluate(extractSpec(PA, PLANET_C))).toBeNull();
  });

  it("uses the observed rate of each raw that has one, and the assumed rate for the rest", () => {
    const richer = evaluate(extractSpec(PA, PLANET_AB), { rateByRaw: new Map([[RA, 3000]]) })!;
    expect(richer.fit).toEqual(evaluate(extractSpec(PA, PLANET_AB), { rate: 3000 })!.fit);
    const other = evaluate(extractSpec(PB, PLANET_AB), { rateByRaw: new Map([[RA, 3000]]) })!;
    expect(other).toEqual(evaluate(extractSpec(PB, PLANET_AB)));
  });

  it("rests on the assumed rate unless every raw it extracts was observed", () => {
    const refined = (rateByRaw: Map<number, number>) =>
      evaluate(extractSpec(XAB, PLANET_AB), { rateByRaw })!.assumptions;
    expect(refined(new Map([[RA, 1500], [RB, 2000]]))).toEqual(["lowsecTax"]);
    expect(refined(new Map([[RA, 1500]]))).toEqual(["rate", "lowsecTax"]);
    expect(refined(new Map())).toEqual(["rate", "lowsecTax"]);
  });

  it("keeps one reset's output within what the planet holds", () => {
    const r = evaluate(extractSpec(PA, PLANET_AB), { rate: 6000, resetDays: 14 })!;
    const { launchpads, storage } = r.fit.buildings;
    expect(r.haulOutM3).toBeLessThanOrEqual(launchpads * 10_000 + storage * 12_000 + 1e-6);
  });

  it("names only the assumptions that apply to its kind", () => {
    const assumed: Economics["assumed"] = ["rate", "lowsecTax", "highsecTax"];
    expect(evaluate(extractSpec(PA, PLANET_AB), { assumed })!.assumptions).toEqual([
      "rate", "lowsecTax",
    ]);
    expect(evaluate(factorySpec(XAB, 1), { assumed })!.assumptions).toEqual(["highsecTax"]);
    expect(evaluate(extractSpec(PA, PLANET_AB), { assumed: ["lowsecTax"] })!.assumptions).toEqual([
      "lowsecTax",
    ]);
  });
});

describe("listSetups", () => {
  it("lists what each planet type can make alone and every factory depth", () => {
    const specs = listSetups(marketData(PRODUCTS));
    const ids = specs.map((s) => s.id);
    expect([...ids].sort()).toEqual(
      [
        `x:${PA}:${PLANET_AB}`, `x:${PB}:${PLANET_AB}`, `x:${XAB}:${PLANET_AB}`,
        `x:${PC}:${PLANET_C}`,
        `f:${XAB}:1`, `f:${XAC}:1`, `f:${SP2}:1`, `f:${SP2}:2`,
      ].sort(),
    );
    expect(new Set(ids).size).toBe(ids.length);
    expect(specs).toContainEqual(extractSpec(XAB, PLANET_AB));
    expect(specs).toContainEqual(factorySpec(SP2, 2));
  });

  it("marks advanced products as needing a high-tech planet", () => {
    const advanced: PiProduct = {
      typeId: 51, name: "Advanced", tier: 4, volume: 100, planetTypeIds: [], price: null,
      recipe: { cycleSeconds: 3600, outputQuantity: 1, inputs: [{ typeId: SP2, quantity: 6 }] },
    };
    const specs = listSetups(marketData([...PRODUCTS, advanced]));
    expect(specs.filter((s) => s.needsHightechPlanet).map((s) => s.id)).toEqual(["f:51:1"]);
  });
});

describe("economicsFor", () => {
  const seller = { accounting: 5, brokerRelations: 5 };

  it("uses the owner's skill for a factory's customs rate", () => {
    const e = economicsFor("factory", { ...DEFAULT_SETTINGS, selling: "orders" }, seller, {
      ccLevel: 4, customsCodeExpertise: 4,
    });
    expect(e).toMatchObject({
      ccLevel: 4, resetDays: 3, selling: "orders", assumed: ["highsecTax"],
    });
    expect(e.customsRate).toBeCloseTo(0.16, 10);
    expect(e.salesTax).toBeCloseTo(0.03375, 10);
    expect(e.brokerFee).toBeCloseTo(0.015, 10);
  });

  it("scales the extraction rate to the reset", () => {
    const owner = { ccLevel: 5, customsCodeExpertise: 4 };
    const e = economicsFor("extract", { ...DEFAULT_SETTINGS, resetDays: 14 }, seller, owner);
    expect(e.rate / 1500).toBeCloseTo(0.4074, 4);
    expect(e.customsRate).toBe(0.1);
    expect(e.assumed).toEqual(["rate", "lowsecTax"]);
    expect(economicsFor("extract", DEFAULT_SETTINGS, seller, owner).rate).toBe(1500);
  });
});
