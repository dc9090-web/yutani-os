import { describe, expect, it } from "vitest";
import { programFactor } from "../../../src/lib/pi/planner/fees.js";
import { indexProducts } from "../../../src/lib/pi/planner/fit.js";
import type { ObservationIndex } from "../../../src/lib/pi/planner/observations.js";
import { DEFAULT_SETTINGS, type PlannerSettings } from "../../../src/lib/pi/planner/settings.js";
import {
  chosenSystems,
  extractionOptions,
  planetEconomics,
  SCORE_PLANETS,
  scoreSystems,
  type PlannerContext,
} from "../../../src/lib/pi/planner/systems.js";
import type { PiProduct, PiSystem, PiSystemPlanet, PlannerCharacter } from "../../../src/lib/pi/types.js";
import {
  marketData, PA, PB, PC, PLANET_AB, PLANET_C, PRODUCTS, RA, RB, RC, withPrices, XAB,
} from "./fixtures.js";

/** Processed C sells for less than its export tax, so a PLANET_C always loses money. */
const PRICES = {
  [PA]: { buyPercentile: 400 },
  [PB]: { buyPercentile: 390 },
  [PC]: { buyPercentile: 10 },
  [XAB]: { buyPercentile: 11_000 },
};

const character: PlannerCharacter = {
  id: 1, name: "Alice", ccLevel: 5, planets: 6, customsCodeExpertise: 5, accounting: 5, brokerRelations: 5,
};

function context(over: {
  tax?: [number, number][];
  rate?: [string, number][];
  settings?: Partial<PlannerSettings>;
  products?: PiProduct[];
} = {}): PlannerContext {
  const data = marketData(over.products ?? withPrices(PRODUCTS, PRICES));
  const obs: ObservationIndex = { tax: new Map(over.tax), rate: new Map(over.rate) };
  return {
    data, obs, index: indexProducts(data.products), seller: character, owner: character,
    settings: { ...DEFAULT_SETTINGS, ...over.settings },
  };
}

const planet = (id: number, typeId = PLANET_AB): PiSystemPlanet => ({ id, typeId, index: id % 100 });

function system(id: number, planets: PiSystemPlanet[], over: Partial<PiSystem> = {}): PiSystem {
  return { id, name: `S${id}`, security: 0.3, jumps: 4, lowsecJumps: 1, planets, ...over };
}

/** `count` planets of one type with ids from `first`. */
const row = (first: number, count: number, typeId = PLANET_AB) =>
  Array.from({ length: count }, (_, i) => planet(first + i, typeId));

const bestProfit = (p: PiSystemPlanet, ctx: PlannerContext) => extractionOptions(p, ctx)[0]!.profit;

describe("planetEconomics", () => {
  it("uses the settings where nothing was observed", () => {
    const eco = planetEconomics(planet(1), context({ tax: [[2, 0.03]], rate: [[`2:${RA}`, 9000]] }));
    expect(eco.customsRate).toBe(0.1);
    expect(eco.rate).toBe(1500);
    expect(eco.rateByRaw?.size).toBe(0);
    expect(eco.assumed).toEqual(["rate", "lowsecTax"]);
  });

  it("uses the planet's observed tax, a tax of 0 included", () => {
    const ctx = context({ tax: [[1, 0.03], [2, 0]] });
    expect(planetEconomics(planet(1), ctx)).toMatchObject({ customsRate: 0.03, assumed: ["rate"] });
    expect(planetEconomics(planet(2), ctx)).toMatchObject({ customsRate: 0, assumed: ["rate"] });
  });

  it("scales an observed rate to the reset, for that raw only", () => {
    const ctx = context({ rate: [[`1:${RA}`, 3000], [`1:${RC}`, 5000]], settings: { resetDays: 14 } });
    const eco = planetEconomics(planet(1), ctx);
    // Raw C is not found on this planet type.
    expect(eco.rateByRaw).toEqual(new Map([[RA, 3000 * programFactor(14)]]));
    expect(eco.rate).toBe(1500 * programFactor(14));
  });
});

describe("extractionOptions", () => {
  it("lists what the planet type allows, best profit first", () => {
    const options = extractionOptions(planet(1), context());
    expect(options.map((o) => o.spec.productId)).toEqual([XAB, PA, PB]);
    expect(options.every((o) => o.spec.planetTypeId === PLANET_AB && o.spec.kind === "extract")).toBe(true);
    expect(extractionOptions(planet(1, PLANET_C), context()).map((o) => o.spec.productId)).toEqual([PC]);
    expect(extractionOptions(planet(1, 999), context())).toEqual([]);
  });

  it("leaves out a setup whose price is missing", () => {
    const products = withPrices(PRODUCTS, { [PA]: { buyPercentile: 400 } });
    expect(extractionOptions(planet(1), context({ products })).map((o) => o.spec.productId)).toEqual([PA]);
  });

  it("earns more at an observed 3% tax than at the assumed 10%", () => {
    const ctx = context({ tax: [[1, 0.03]] });
    expect(bestProfit(planet(1), ctx)).toBeGreaterThan(bestProfit(planet(2), ctx));
    expect(extractionOptions(planet(1), ctx)[0]!.assumptions).toEqual(["rate"]);
    expect(extractionOptions(planet(2), ctx)[0]!.assumptions).toEqual(["rate", "lowsecTax"]);
  });

  it("applies an observed rate only to what is made from that raw", () => {
    const ctx = context({ rate: [[`1:${RA}`, 3000]] });
    const of = (p: PiSystemPlanet, productId: number) =>
      extractionOptions(p, ctx).find((o) => o.spec.productId === productId)!;
    expect(of(planet(1), PA).profit).toBeGreaterThan(of(planet(2), PA).profit);
    expect(of(planet(1), PA).assumptions).toEqual(["lowsecTax"]);
    expect(of(planet(1), PB)).toEqual(of(planet(2), PB));
    expect(of(planet(1), XAB).assumptions).toEqual(["rate", "lowsecTax"]);
  });
});

describe("scoreSystems", () => {
  it("adds up the best five planets, whatever their order", () => {
    // Planet 107, the last of seven, has the lowest tax.
    const ctx = context({ tax: [[107, 0]] });
    const [scored] = scoreSystems([system(1, row(101, 7))], ctx);
    expect(SCORE_PLANETS).toBe(5);
    expect(scored!.planets.map((p) => p.planet.id)).toEqual([101, 102, 103, 104, 105, 106, 107]);
    expect(scored!.score).toBeCloseTo(bestProfit(planet(107), ctx) + 4 * bestProfit(planet(101), ctx), 4);
  });

  it("ignores planets whose best setup loses money or that have none", () => {
    const ctx = context();
    const [scored] = scoreSystems([system(1, [planet(1), planet(2, PLANET_C), planet(3, 999)])], ctx);
    expect(scored!.score).toBe(bestProfit(planet(1), ctx));
    expect(scored!.planets[1]!.best!.profit).toBeLessThan(0);
    expect(scored!.planets[2]!.best).toBeNull();
  });

  it("scores 0 where nothing profits", () => {
    const [scored] = scoreSystems([system(1, [planet(1, PLANET_C)])], context());
    expect(scored).toMatchObject({ score: 0, assumed: false });
  });

  it("drops systems beyond the search distance", () => {
    const systems = [system(1, row(1, 1), { jumps: 6 }), system(2, row(11, 1), { jumps: 7 })];
    expect(scoreSystems(systems, context()).map((s) => s.system.id)).toEqual([1]);
    expect(scoreSystems(systems, context({ settings: { maxJumps: 5 } }))).toEqual([]);
  });

  it("orders by score, then jumps, then name", () => {
    const systems = [
      system(1, row(1, 2), { jumps: 5 }),
      system(2, row(11, 2), { name: "Zed" }),
      system(3, row(21, 2), { name: "Abe" }),
      system(4, row(31, 3), { jumps: 6 }),
    ];
    expect(scoreSystems(systems, context()).map((s) => s.system.id)).toEqual([4, 3, 2, 1]);
  });

  it("rests on no assumption only when all five scored planets are fully observed", () => {
    const planets = [...row(1, 5), planet(6, PLANET_C)];
    const tax = row(1, 5).map((p): [number, number] => [p.id, 0.05]);
    const rate = row(1, 5).flatMap((p): [string, number][] => [[`${p.id}:${RA}`, 2000], [`${p.id}:${RB}`, 2000]]);
    const assumed = (over: Parameters<typeof context>[0]) => scoreSystems([system(1, planets)], context(over))[0]!.assumed;
    expect(assumed({ tax, rate })).toBe(false);
    expect(assumed({ tax: tax.slice(1), rate })).toBe(true);
    expect(assumed({ tax, rate: rate.slice(1) })).toBe(true);
    expect(assumed({})).toBe(true);
  });

  it("gives each planet the same result as looking at it alone", () => {
    const ctx = context({ tax: [[2, 0.03]], rate: [[`3:${RB}`, 4000]] });
    const [scored] = scoreSystems([system(1, row(1, 4))], ctx);
    for (const { planet: p, best } of scored!.planets) expect(best).toEqual(extractionOptions(p, ctx)[0]);
  });

  it("scores 60 systems of 10 planets in well under a second", () => {
    const systems = Array.from({ length: 60 }, (_, i) =>
      system(i + 1, [...row(i * 100, 5), ...row(i * 100 + 5, 5, PLANET_C)]));
    // Two planets in every system have been observed.
    const tax = systems.map((s): [number, number] => [s.planets[0]!.id, 0.05]);
    const rate = systems.map((s): [string, number] => [`${s.planets[1]!.id}:${RA}`, 2500]);
    const ctx = context({ tax, rate });
    const start = performance.now();
    expect(scoreSystems(systems, ctx)).toHaveLength(60);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("chosenSystems", () => {
  const settings = (systemIds: number[]) => ({ ...DEFAULT_SETTINGS, systemIds });
  const scored = scoreSystems([system(1, row(1, 1)), system(2, row(11, 3)), system(3, row(21, 2))], context());
  const ids = (systemIds: number[]) => chosenSystems(scored, settings(systemIds)).map((s) => s.system.id);

  it("keeps the chosen order and ignores ids that are not offered", () => {
    expect(ids([1, 99, 2])).toEqual([1, 2]);
  });

  it("falls back to the top-scored system", () => {
    expect(ids([])).toEqual([2]);
    expect(ids([99])).toEqual([2]);
  });

  it("is empty when no system is in range", () => {
    expect(chosenSystems([], settings([]))).toEqual([]);
    expect(chosenSystems([], settings([1]))).toEqual([]);
  });
});
