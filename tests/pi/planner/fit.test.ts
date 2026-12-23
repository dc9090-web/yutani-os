import { describe, expect, it } from "vitest";
import {
  buildingCount,
  fitExtraction,
  fitFactory,
  indexProducts,
  withinBudget,
  type Buildings,
  type Fit,
} from "../../../src/lib/pi/planner/fit.js";
import type { PiProduct } from "../../../src/lib/pi/types.js";
import { PA, PB, PC, PRODUCTS, RA, RB, RC, SP2, XAB, XAC } from "./fixtures.js";

const index = indexProducts(PRODUCTS);
const LEVELS = [0, 1, 2, 3, 4, 5];
const NONE: Buildings = {
  ecus: 0, heads: 0, basic: 0, advanced: 0, hightech: 0, launchpads: 0, storage: 0,
};

const ADV = 51;
const advanced: PiProduct = {
  typeId: ADV, name: "Advanced", tier: 4, volume: 100, planetTypeIds: [], price: null,
  recipe: {
    cycleSeconds: 3600, outputQuantity: 1,
    inputs: [{ typeId: SP2, quantity: 6 }, { typeId: PA, quantity: 40 }],
  },
};

/** PRODUCTS with one product's fields replaced. */
function indexWith(typeId: number, over: Partial<PiProduct>) {
  return indexProducts(PRODUCTS.map((p) => (p.typeId === typeId ? { ...p, ...over } : p)));
}

describe("budget", () => {
  it("counts every building except heads", () => {
    expect(
      buildingCount({
        ecus: 2, heads: 16, basic: 4, advanced: 3, hightech: 5, launchpads: 1, storage: 6,
      }),
    ).toBe(21);
  });

  it("includes the link reserve", () => {
    // 25 buildings: 17,500 + 500 + 375 = 18,375 MW. A 26th makes 19,090.
    expect(withinBudget({ ...NONE, advanced: 22, launchpads: 1, storage: 2 }, 5)).toBe(true);
    expect(withinBudget({ ...NONE, advanced: 23, launchpads: 1, storage: 2 }, 5)).toBe(false);
  });

  it("is limited by CPU as well as power", () => {
    // Level 0: 3,600 + 400 + 20 tf against 1,675, though 1,215 MW is well within 6,000.
    expect(withinBudget({ ...NONE, launchpads: 1 }, 0)).toBe(false);
  });
});

describe("fitExtraction", () => {
  it("spreads heads over two units for a processed product at a low rate", () => {
    const e = fitExtraction(index, PA, new Set([RA]), 1500, 72, 5)!;
    expect(e.buildings).toEqual({
      ecus: 2, heads: 16, basic: 4, advanced: 0, hightech: 0, launchpads: 1, storage: 0,
    });
    expect(e.outputPerHour).toBe(160);
    expect(e.power).toBe(18_505);
    // 2×400 + 16×110 + 4×200 + 3,600 + 400 + 7×20
    expect(e.cpu).toBe(7_500);
    // 81,000 + 6,310,000 + 2×45,000 + 4×75,000 + 900,000
    expect(e.cost).toBe(7_681_000);
    expect(e.inputsPerHour).toEqual([]);
    expect(e.headsByRaw).toEqual([{ typeId: RA, heads: 16 }]);
  });

  it("uses one full unit at a high rate", () => {
    const e = fitExtraction(index, PA, new Set([RA]), 6000, 72, 5)!;
    expect(e.buildings).toMatchObject({ ecus: 1, heads: 10, basic: 10 });
    expect(e.outputPerHour).toBe(400);
  });

  it("refines on one planet only when it yields both raws", () => {
    expect(fitExtraction(index, XAB, new Set([RA]), 1500, 72, 5)).toBeNull();
    // 7 heads a raw give 70 processed an hour, 8.75 refined; 8 a raw would need 19,935 MW.
    const r = fitExtraction(index, XAB, new Set([RA, RB]), 1500, 72, 5)!;
    expect(r.buildings).toEqual({
      ecus: 2, heads: 14, basic: 4, advanced: 2, hightech: 0, launchpads: 1, storage: 0,
    });
    expect(r.outputPerHour).toBeCloseTo(8.75, 10);
    expect(r.headsByRaw).toEqual([{ typeId: RA, heads: 7 }, { typeId: RB, heads: 7 }]);
    expect(r.inputsPerHour).toEqual([]);
  });

  it("returns null for what cannot be extracted", () => {
    const all = new Set([RA, RB, RC]);
    expect(fitExtraction(index, PA, new Set([RB]), 1500, 72, 5)).toBeNull();
    expect(fitExtraction(index, SP2, all, 1500, 72, 5)).toBeNull();
    expect(fitExtraction(index, RA, all, 1500, 72, 5)).toBeNull();
    expect(fitExtraction(index, 999, all, 1500, 72, 5)).toBeNull();
    expect(fitExtraction(index, PA, all, 0, 72, 5)).toBeNull();
    expect(fitExtraction(indexWith(PA, { recipe: null }), XAB, all, 1500, 72, 5)).toBeNull();
  });
});

describe("facilities by what they make", () => {
  const sum = (fit: Fit) => fit.facilities.reduce((n, f) => n + f.count, 0);

  it("lists one basic entry for a processed product", () => {
    const fit = fitExtraction(index, PA, new Set([RA]), 1500, 72, 5)!;
    expect(fit.facilities).toEqual([{ typeId: PA, kind: "basic", count: fit.buildings.basic }]);
  });

  it("lists a refined product first, then its processed inputs", () => {
    const fit = fitExtraction(index, XAB, new Set([RA, RB]), 1500, 72, 5)!;
    expect(fit.facilities.map((f) => [f.typeId, f.kind])).toEqual([[XAB, "advanced"], [PA, "basic"], [PB, "basic"]]);
    expect(fit.facilities[0]!.count).toBe(fit.buildings.advanced);
    expect(sum(fit)).toBe(fit.buildings.advanced + fit.buildings.basic);
  });

  it("lists one entry for a factory that buys its inputs", () => {
    const fit = fitFactory(index, XAB, 1, 72, 5)!;
    expect(fit.facilities).toEqual([{ typeId: XAB, kind: "advanced", count: fit.buildings.advanced }]);
  });

  it("lists a specialized product, then the refined inputs made beside it", () => {
    const fit = fitFactory(index, SP2, 2, 72, 5)!;
    expect(fit.facilities.map((f) => [f.typeId, f.kind])).toEqual(
      [[SP2, "advanced"], [XAB, "advanced"], [XAC, "advanced"]]);
    expect(sum(fit)).toBe(fit.buildings.advanced);
  });
});

describe("fitExtraction with a rate per raw", () => {
  const both = new Set([RA, RB]);
  const heads = (fit: Fit, rawId: number) => fit.headsByRaw.find((h) => h.typeId === rawId)!.heads;

  it("puts fewer heads on the richer raw", () => {
    const uniform = fitExtraction(index, XAB, both, 1500, 72, 5)!;
    const uneven = fitExtraction(index, XAB, both, (raw) => (raw === RB ? 3000 : 1500), 72, 5)!;
    expect(heads(uneven, RB)).toBeLessThan(heads(uniform, RB));
    expect(uneven.outputPerHour).toBeGreaterThanOrEqual(uniform.outputPerHour);
  });

  it("matches a plain number when every raw has the same rate", () => {
    expect(fitExtraction(index, XAB, both, () => 1500, 72, 5)).toEqual(
      fitExtraction(index, XAB, both, 1500, 72, 5),
    );
  });

  it("is null when a raw it needs has no usable rate", () => {
    expect(fitExtraction(index, XAB, both, (raw) => (raw === RB ? 0 : 1500), 72, 5)).toBeNull();
    expect(fitExtraction(index, XAB, both, () => NaN, 72, 5)).toBeNull();
  });
});

describe("fitExtraction and what the planet holds", () => {
  const outputM3 = (fit: Fit, hours: number) => fit.outputPerHour * hours * 0.19;
  const capacity = ({ buildings: b }: Fit) => b.launchpads * 10_000 + b.storage * 12_000;

  it("never makes more in one reset than the launchpads and storage hold", () => {
    for (const [rate, hours] of [[6000, 72], [3000, 336], [20_000, 336]] as const) {
      const fit = fitExtraction(index, PA, new Set([RA]), rate, hours, 5)!;
      expect(outputM3(fit, hours)).toBeLessThanOrEqual(capacity(fit) + 1e-6);
    }
  });

  it("adds storage when that yields more than running fewer heads", () => {
    const fit = fitExtraction(index, PA, new Set([RA]), 3000, 336, 5)!;
    expect(fit.buildings.storage).toBe(1);
    // One launchpad alone would stop at 10,000 m³.
    expect(outputM3(fit, 336)).toBeGreaterThan(10_000);
  });

  it("is null without a volume or a reset", () => {
    const raws = new Set([RA]);
    expect(fitExtraction(indexWith(PA, { volume: null }), PA, raws, 1500, 72, 5)).toBeNull();
    expect(fitExtraction(index, PA, raws, 1500, 0, 5)).toBeNull();
  });
});

describe("fitFactory", () => {
  it("trades storage against facilities for a refined product", () => {
    const f = fitFactory(index, XAB, 1, 72, 5)!;
    expect(f.buildings).toEqual({
      ecus: 0, heads: 0, basic: 0, advanced: 22, hightech: 0, launchpads: 1, storage: 2,
    });
    expect(f.outputPerHour).toBe(110);
    expect(f.inputsPerHour).toEqual([{ typeId: PA, units: 880 }, { typeId: PB, units: 880 }]);
    expect(f.headsByRaw).toEqual([]);
    expect(f.cost).toBe(13_291_000);
  });

  it("runs facilities part-time when that yields more", () => {
    // Five specialized fed by nine + nine refined beats four fed by eight + eight.
    const s = fitFactory(index, SP2, 2, 72, 5)!;
    expect(s.buildings.advanced).toBe(23);
    expect(s.outputPerHour).toBeCloseTo(13.5, 10);
    // PA feeds both refined inputs, so it is bought once, summed.
    expect(s.inputsPerHour.map((x) => x.typeId)).toEqual([PA, PB, PC]);
    expect(s.inputsPerHour[0]!.units).toBeCloseTo(720, 6);
    expect(s.inputsPerHour[1]!.units).toBeCloseTo(360, 6);
  });

  it("never needs more inputs than the planet can store", () => {
    const hours = 14 * 24;
    const long = fitFactory(index, XAB, 1, hours, 5)!;
    const inputM3 = long.inputsPerHour.reduce((sum, x) => sum + x.units * 0.19, 0) * hours;
    expect(inputM3).toBeLessThanOrEqual(
      long.buildings.launchpads * 10_000 + long.buildings.storage * 12_000 + 1e-6,
    );
    expect(long.outputPerHour).toBeLessThan(110);
  });

  it("makes advanced products in high-tech plants, from mixed tiers", () => {
    const f = fitFactory(indexProducts([...PRODUCTS, advanced]), ADV, 1, 72, 5)!;
    expect(f.buildings.hightech).toBeGreaterThanOrEqual(1);
    expect(f.buildings.advanced).toBe(0);
    expect(f.inputsPerHour).toEqual([
      { typeId: PA, units: f.outputPerHour * 40 },
      { typeId: SP2, units: f.outputPerHour * 6 },
    ]);
  });

  it("returns null where the depth or the product does not apply", () => {
    expect(fitFactory(index, PA, 1, 72, 5)).toBeNull();
    expect(fitFactory(index, RA, 1, 72, 5)).toBeNull();
    expect(fitFactory(index, XAB, 2, 72, 5)).toBeNull();
    expect(fitFactory(index, 999, 1, 72, 5)).toBeNull();
    expect(fitFactory(indexWith(XAB, { recipe: null }), XAB, 1, 72, 5)).toBeNull();
    expect(fitFactory(indexWith(XAC, { recipe: null }), SP2, 2, 72, 5)).toBeNull();
    // Without a volume the storage rule cannot be applied.
    expect(fitFactory(indexWith(PA, { volume: null }), XAB, 1, 72, 5)).toBeNull();
    const withoutPB = indexProducts(PRODUCTS.filter((p) => p.typeId !== PB));
    expect(fitFactory(withoutPB, XAB, 1, 72, 5)).toBeNull();
    expect(fitFactory(withoutPB, SP2, 2, 72, 5)).toBeNull();
  });
});

describe("every command center level", () => {
  it("stays within budget and never returns an idle planet", () => {
    for (const level of LEVELS) {
      for (const fit of [
        fitExtraction(index, PA, new Set([RA]), 1500, 72, level),
        fitFactory(index, XAB, 1, 72, level),
        fitFactory(index, SP2, 2, 72, level),
      ]) {
        if (level === 0) expect(fit).toBeNull(); // a launchpad alone is over its CPU
        if (level === 5) expect(fit).not.toBeNull();
        if (fit) {
          expect(withinBudget(fit.buildings, level)).toBe(true);
          expect(fit.outputPerHour).toBeGreaterThan(0);
        }
      }
    }
  });

  it("fits the whole set in well under a second", () => {
    const all = new Set([RA, RB, RC]);
    const start = performance.now();
    for (const p of PRODUCTS) {
      fitExtraction(index, p.typeId, all, 1500, 72, 5);
      fitFactory(index, p.typeId, 1, 72, 5);
      fitFactory(index, p.typeId, 2, 72, 5);
    }
    expect(performance.now() - start).toBeLessThan(1500);
  });
});

// The fit walks output levels rather than every combination of counts. These plain enumerations
// follow the rules as written and must agree on output, cost and building count.
describe("against a full enumeration", () => {
  type Candidate = { output: number; cost: number; count: number };

  function better(b: Buildings, output: number, level: number, best: Candidate | null) {
    if (output <= 0 || !withinBudget(b, level)) return best;
    const cost =
      81_000 +
      [580_000, 930_000, 1_200_000, 1_500_000, 2_100_000]
        .slice(0, level)
        .reduce((sum, x) => sum + x, 0) +
      b.ecus * 45_000 + b.basic * 75_000 + b.advanced * 250_000 +
      b.storage * 250_000 + b.launchpads * 900_000;
    const count = buildingCount(b);
    if (best) {
      if (output < best.output - 1e-7) return best;
      if (output <= best.output + 1e-7) {
        if (cost > best.cost || (cost === best.cost && count >= best.count)) return best;
      }
    }
    return { output, cost, count };
  }

  function expectSame(fit: Fit | null, best: Candidate | null) {
    if (!best) {
      expect(fit).toBeNull();
      return;
    }
    expect(fit).not.toBeNull();
    expect(fit!.outputPerHour).toBeCloseTo(best.output, 6);
    expect(fit!.cost).toBe(best.cost);
    expect(buildingCount(fit!.buildings)).toBe(best.count);
  }

  it("agrees for extraction", () => {
    for (const level of LEVELS) {
      for (const rate of [400, 1500, 2350, 6000, 20_000]) {
        let processed: Candidate | null = null;
        let refined: Candidate | null = null;
        for (let h = 1; h <= 25; h++) {
          for (let b = 1; b <= 20; b++) {
            const one = { ...NONE, ecus: Math.ceil(h / 10), heads: h, basic: b, launchpads: 1 };
            processed = better(one, Math.min(h * rate, b * 6000) / 150, level, processed);
            for (let h2 = 1; h2 <= 25; h2++) {
              if (550 * (h + h2) > 19_000) break;
              for (let b2 = 1; b2 <= 20 - b; b2++) {
                const batches = Math.min(h * rate, b * 6000, h2 * rate, b2 * 6000) / 6000;
                for (let a = 1; a <= Math.ceil(batches); a++) {
                  const two = {
                    ...one,
                    ecus: Math.ceil(h / 10) + Math.ceil(h2 / 10),
                    heads: h + h2, basic: b + b2, advanced: a,
                  };
                  refined = better(two, 5 * Math.min(a, batches), level, refined);
                }
              }
            }
          }
        }
        expectSame(fitExtraction(index, PA, new Set([RA]), rate, 72, level), processed);
        expectSame(fitExtraction(index, XAB, new Set([RA, RB]), rate, 72, level), refined);
      }
    }
  });

  it("agrees for extraction over long resets, where storage is the limit", () => {
    for (const level of LEVELS) {
      for (const hours of [168, 336]) {
        for (const rate of [1500, 3000, 6000, 20_000]) {
          let best: Candidate | null = null;
          for (let l = 1; l <= 6; l++) {
            for (let s = 0; s <= 20; s++) {
              const storable = (l * 10_000 + s * 12_000) / (hours * 0.19);
              for (let h = 1; h <= 25; h++) {
                for (let b = 1; b <= 20; b++) {
                  const all = {
                    ...NONE, ecus: Math.ceil(h / 10), heads: h, basic: b, launchpads: l, storage: s,
                  };
                  const output = Math.min(storable, Math.min(h * rate, b * 6000) / 150);
                  best = better(all, output, level, best);
                }
              }
            }
          }
          expectSame(fitExtraction(index, PA, new Set([RA]), rate, hours, level), best);
        }
      }
    }
  });

  it("agrees for factories", () => {
    for (const level of LEVELS) {
      for (const hours of [24, 72, 168, 336]) {
        let depth1: Candidate | null = null;
        let depth2: Candidate | null = null;
        for (let l = 1; l <= 6; l++) {
          for (let s = 0; s <= 25; s++) {
            const storable = (l * 10_000 + s * 12_000) / hours;
            const hub = { ...NONE, launchpads: l, storage: s };
            for (let n = 1; n <= 25 - s; n++) {
              const u = Math.min(1, storable / (n * 80 * 0.19));
              depth1 = better({ ...hub, advanced: n }, n * 5 * u, level, depth1);
              for (let i = 1; i <= 25 - n; i++) {
                for (let j = 1; j <= 25 - n - i; j++) {
                  const batches = Math.min(n, (i * 5) / 10, (j * 5) / 10);
                  // A batch takes 10 + 10 refined, each 16 processed.
                  const u2 = Math.min(1, storable / (batches * 20 * 16 * 0.19));
                  const b = { ...hub, advanced: n + i + j };
                  depth2 = better(b, batches * 3 * u2, level, depth2);
                }
              }
            }
          }
        }
        expectSame(fitFactory(index, XAB, 1, hours, level), depth1);
        expectSame(fitFactory(index, SP2, 2, hours, level), depth2);
      }
    }
  });
});
