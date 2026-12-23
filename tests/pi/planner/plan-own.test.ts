import { describe, expect, it } from "vitest";
import { indexProducts } from "../../../src/lib/pi/planner/fit.js";
import { buildPlan, type Plan, type PlanInput, type PlanSlot, type PlanWarning } from "../../../src/lib/pi/planner/plan.js";
import { DEFAULT_SETTINGS, type PlannerSettings } from "../../../src/lib/pi/planner/settings.js";
import type { PiMarketData, PiPrice, PiSystem, PlannerCharacter } from "../../../src/lib/pi/types.js";
import {
  fullSizeMarket, lowsecSystem, marketData, PA, PB, PC, PLANET_AB, PLANET_C, plannerCharacter, PRODUCTS, RA, RB,
  SP2, withPrices, XAB, XAC,
} from "./fixtures.js";

type Prices = Record<number, Partial<PiPrice>>;

const PLENTY = 1e12;
const at = (price: number, over: Partial<PiPrice> = {}): Partial<PiPrice> => ({
  buyPercentile: price, sellPercentile: price, buyVolume: PLENTY, sellVolume: PLENTY, ...over,
});
const PRICES: Prices = { [PA]: at(400), [PB]: at(400), [PC]: at(400), [XAB]: at(11_000), [XAC]: at(12_000) };

interface Over {
  settings?: Partial<PlannerSettings>;
  characters?: PlannerCharacter[];
  systems?: PiSystem[];
  tax?: [number, number][];
  rate?: [string, number][];
  data?: PiMarketData;
}

/** At 9,000 per head per hour one planet processes 11,520 a day, so a refined factory (2,640 a day
 *  from 21,120 of each input) needs 1.83 planets per input. */
function input(prices: Prices, over: Over = {}): PlanInput {
  const data = over.data ?? marketData(withPrices(PRODUCTS, prices));
  const characters = over.characters ?? [plannerCharacter(1, "Alice")];
  return {
    data, index: indexProducts(data.products),
    settings: { ...DEFAULT_SETTINGS, inputs: "own", shareCap: 1, lowsecRate: 9_000, ...over.settings },
    characters, seller: characters[0]!, obs: { tax: new Map(over.tax), rate: new Map(over.rate) },
    systems: over.systems ?? [],
  };
}

const slotsOf = (plan: Plan): PlanSlot[] => plan.characters.flatMap((c) => c.slots);
const chainSlots = (plan: Plan, productId?: number) =>
  slotsOf(plan).filter((s) => s.chainProductId !== null && (productId === undefined || s.chainProductId === productId));
const made = (slots: PlanSlot[]) => slots.map((s) => s.result.spec.productId);
const warning = <K extends PlanWarning["kind"]>(plan: Plan, kind: K) =>
  plan.warnings.filter((w): w is Extract<PlanWarning, { kind: K }> => w.kind === kind);

const twoTypes = [lowsecSystem(1, [PLANET_AB, PLANET_AB, PLANET_C, PLANET_C])];

describe("a refined chain", () => {
  it("takes whole planets and sells what they make beyond its need", () => {
    const plan = buildPlan(input(PRICES, { systems: twoTypes }));
    const slots = chainSlots(plan);
    expect(made(slots)).toEqual([XAC, PA, PA, PC, PC]);
    expect(slots.map((s) => s.place?.planetId ?? null)).toEqual([null, 101, 102, 103, 104]);
    expect(slots.every((s) => s.chainProductId === XAC)).toBe(true);

    // Surplus: 2 × 11,520 − 21,120 = 1,920 a day of each input.
    const revenue = 2_640 * 12_000 + 2 * 1_920 * 400;
    // Low-sec 10%: 40 ISK on each of 46,080 processed units shipped.
    // High-sec 15%: 30 ISK on each of 42,240 taken in, 1,080 on each refined unit shipped.
    const customs = 46_080 * 40 + 42_240 * 30 + 2_640 * 1_080;
    const profit = revenue - customs - 0.03375 * revenue;
    expect(profit).toBeCloseTo(26_133_360, 4);
    for (const slot of slots) {
      expect(slot.profit).toBeCloseTo(profit / 5, 4);
      expect(slot.chain).toEqual({
        revenue: expect.closeTo(revenue, 4), customs: expect.closeTo(customs, 4), fees: expect.closeTo(0.03375 * revenue, 4),
        profit: expect.closeTo(profit, 4), planets: 5,
      });
    }
    expect(plan.totals.profitPerDay).toBeCloseTo(profit, 4);
    expect(plan.warnings.map((w) => w.kind)).toEqual(["missingPrice", "assumedRate", "assumedTax"]);
  });

  it("has no working capital", () => {
    const plan = buildPlan(input(PRICES, { systems: twoTypes }));
    expect(chainSlots(plan)[0]!.result.workingCapital).toBeGreaterThan(0);
    expect(plan.totals.workingCapital).toBe(0);
  });

  it("is not offered when a planet type it needs is missing or taken up", () => {
    const only = (types: number[]) =>
      buildPlan(input(PRICES, { systems: [lowsecSystem(1, types)], characters: [plannerCharacter(1, "Alice", { planets: 6 })] }));
    expect(chainSlots(only([PLANET_C, PLANET_C, PLANET_C]))).toEqual([]);
    // One planet cannot supply 21,120 a day.
    expect(chainSlots(only([PLANET_AB, PLANET_AB, PLANET_C]))).toEqual([]);
    // Four AB planets feed refined AB instead.
    expect(made(chainSlots(only(Array(4).fill(PLANET_AB))))).toEqual([XAB, PA, PA, PB, PB]);
  });

  it("is not offered when there are too few slots", () => {
    const plan = buildPlan(input(PRICES, { systems: twoTypes, characters: [plannerCharacter(1, "Alice", { planets: 4 })] }));
    expect(chainSlots(plan)).toEqual([]);
    expect(slotsOf(plan)).toHaveLength(4);
  });

  it("takes the planets with the best observed output first and stops when the need is covered", () => {
    const systems = [lowsecSystem(1, [PLANET_AB, PLANET_AB, PLANET_AB, PLANET_C, PLANET_C])];
    const both = buildPlan(input(PRICES, { systems, rate: [[`103:${RA}`, 9_500]] }));
    expect(chainSlots(both).filter((s) => s.result.spec.productId === PA).map((s) => s.place!.planetId)).toEqual([103, 101]);
  });

  it("pays each extraction planet's own observed tax", () => {
    const profit = (tax: [number, number][]) => buildPlan(input(PRICES, { systems: twoTypes, tax })).totals.profitPerDay;
    // 10 points of 400 ISK on 11,520 units.
    expect(profit([[101, 0]]) - profit([])).toBeCloseTo(11_520 * 40, 4);
  });

  it("puts factories on the highest Customs Code Expertise and extraction on the lowest", () => {
    const characters = [
      plannerCharacter(1, "Alice", { planets: 2, customsCodeExpertise: 1 }),
      plannerCharacter(2, "Bob", { planets: 2, customsCodeExpertise: 5 }),
      plannerCharacter(3, "Carl", { planets: 2, customsCodeExpertise: 1 }),
    ];
    const plan = buildPlan(input(PRICES, { systems: twoTypes, characters }));
    expect(plan.characters.map((c) => made(c.slots))).toEqual([[PA, PA], [XAC], [PC, PC]]);
  });

  it("takes more factory planets where the owners' command centers are smaller", () => {
    // A level 5 specialized factory needs exactly two level 5 refined factories per input.
    const systems = [lowsecSystem(1, [...Array(20).fill(PLANET_AB), ...Array(10).fill(PLANET_C)])];
    const prices: Prices = { ...PRICES, [XAB]: at(1), [XAC]: at(1), [SP2]: at(200_000) };
    const factories = (ccLevel: number) => {
      const characters = [
        plannerCharacter(1, "Alice", { planets: 1 }),
        plannerCharacter(2, "Bob", { planets: 40, customsCodeExpertise: 4, ccLevel }),
      ];
      const plan = buildPlan(input(prices, { systems, characters }));
      return made(chainSlots(plan)).filter((id) => id === XAB).length;
    };
    expect(factories(5)).toBe(2);
    expect(factories(4)).toBeGreaterThan(2);
  });
});

describe("the share cap", () => {
  const systems = [lowsecSystem(1, [...Array(8).fill(PLANET_AB), PLANET_C, PLANET_C, PLANET_C, PLANET_C])];
  const characters = [plannerCharacter(1, "Alice", { planets: 10 })];

  it("refuses the second copy of a chain and takes the next product", () => {
    const free = buildPlan(input(PRICES, { systems, characters }));
    expect(chainSlots(free, XAC)).toHaveLength(10);
    // One reset of one chain is 7,920.
    const capped = buildPlan(input({ ...PRICES, [XAC]: at(12_000, { buyVolume: 8_000 }) }, { systems, characters }));
    expect(chainSlots(capped, XAC)).toHaveLength(5);
    expect(chainSlots(capped, XAB)).toHaveLength(5);
    expect(warning(capped, "shareCap")).toEqual([{ kind: "shareCap", productId: XAC, side: "sold" }]);
  });

  it("counts the surplus", () => {
    // 5,760 surplus per reset of each input.
    const book = (buyVolume: number) =>
      buildPlan(input({ ...PRICES, [PC]: at(400, { buyVolume }) }, { systems: twoTypes }));
    expect(chainSlots(book(5_760))).toHaveLength(5);
    expect(chainSlots(book(5_700))).toEqual([]);
    expect(warning(book(5_700), "shareCap")).toContainEqual({ kind: "shareCap", productId: PC, side: "sold" });
  });

  it("is why slots are empty when it keeps out a chain that would have used them", () => {
    // The refused chain needs a factory slot besides the four planets the single setups take.
    const plan = buildPlan(input({ ...PRICES, [XAC]: at(12_000, { buyVolume: 1 }) }, { systems: twoTypes }));
    expect(chainSlots(plan)).toEqual([]);
    expect(slotsOf(plan)).toHaveLength(4);
    expect(warning(plan, "emptySlots")).toEqual([{ kind: "emptySlots", count: 1, reason: "capReached" }]);
    expect(warning(buildPlan(input(PRICES, { systems: twoTypes })), "emptySlots")).toEqual([]);
  });

  it("is not why slots are empty once other chains took the planets", () => {
    // Refined AC is refused first, then the refined AB chain takes every AB planet it needs.
    const planets = [lowsecSystem(1, [...Array(4).fill(PLANET_AB), PLANET_C, PLANET_C])];
    const over: Over = { systems: planets, characters: [plannerCharacter(1, "Alice", { planets: 9 })] };
    const plan = buildPlan(input({ ...PRICES, [XAC]: at(12_000, { buyVolume: 1 }) }, over));
    expect(chainSlots(plan, XAB)).toHaveLength(5);
    expect(warning(plan, "shareCap")).toContainEqual({ kind: "shareCap", productId: XAC, side: "sold" });
    expect(warning(plan, "emptySlots")).toEqual([{ kind: "emptySlots", count: 2, reason: "nothingProfits" }]);
  });
});

describe("missing prices", () => {
  it("leave an unpriced surplus unsold and say so", () => {
    const plan = buildPlan(input({ ...PRICES, [PC]: {} }, { systems: twoTypes }));
    const slots = chainSlots(plan);
    expect(made(slots)).toEqual([XAC, PA, PA, PC, PC]);
    const revenue = 2_640 * 12_000 + 1_920 * 400;
    // Only the 21,120 processed C the chain needs are shipped.
    const customs = (23_040 + 21_120) * 40 + 42_240 * 30 + 2_640 * 1_080;
    expect(plan.totals.profitPerDay).toBeCloseTo(revenue - customs - 0.03375 * revenue, 4);
    // Extracting processed C, and the specialized chain.
    expect(warning(plan, "missingPrice")).toEqual([{ kind: "missingPrice", count: 2 }]);
  });

  it("leave out a chain whose product has none", () => {
    const plan = buildPlan(input({ ...PRICES, [XAC]: {} }, { systems: twoTypes }));
    expect(chainSlots(plan)).toEqual([]);
    expect(warning(plan, "missingPrice")).toEqual([{ kind: "missingPrice", count: 2 }]);
  });
});

describe("the rest of the slots", () => {
  it("get single extraction setups, never a factory with bought inputs", () => {
    const systems = [lowsecSystem(1, [PLANET_AB, PLANET_AB, PLANET_C, PLANET_C, PLANET_C])];
    const plan = buildPlan(input(PRICES, { systems, characters: [plannerCharacter(1, "Alice", { planets: 8 })] }));
    const single = slotsOf(plan).filter((s) => s.chainProductId === null);
    expect(single.map((s) => [s.result.spec.id, s.place!.planetId, s.profit])).toEqual([
      [`x:${PC}:${PLANET_C}`, 105, single[0]!.result.profit],
    ]);
    expect(plan.characters[0]!.empty).toBe(2);
    const ids = slotsOf(plan).flatMap((s) => (s.place ? [s.place.planetId] : []));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(5);
  });

  it("say that extraction ran out when the chains took every planet", () => {
    const plan = buildPlan(input(PRICES, { systems: twoTypes, characters: [plannerCharacter(1, "Alice", { planets: 8 })] }));
    expect(warning(plan, "extractionFull")).toEqual([{ kind: "extractionFull", unusedSlots: 3 }]);
    expect(warning(plan, "emptySlots")).toEqual([{ kind: "emptySlots", count: 3, reason: "nothingProfits" }]);
  });

  it("are all there is when no chain profits: the same as extraction alone with inputs bought", () => {
    // Refined goods sell below their export tax, and no factory profits with bought inputs either.
    const prices: Prices = { ...PRICES, [XAB]: at(100), [XAC]: at(100), [SP2]: at(100) };
    const over: Over = { systems: twoTypes, characters: [plannerCharacter(1, "Alice"), plannerCharacter(2, "Bob")] };
    const own = buildPlan(input(prices, over));
    expect(slotsOf(own)).toHaveLength(4);
    expect(own).toEqual(buildPlan(input(prices, { ...over, settings: { inputs: "bought" } })));
  });

  it("stay empty without a system", () => {
    const plan = buildPlan(input(PRICES));
    expect(slotsOf(plan)).toEqual([]);
    expect(plan.warnings).toEqual([{ kind: "noSystem" }, { kind: "emptySlots", count: 5, reason: "nothingProfits" }]);
  });
});

describe("the plan at full size", () => {
  const data = fullSizeMarket();
  const characters = [6, 5, 5, 5].map((planets, i) =>
    plannerCharacter(i + 1, `C${i + 1}`, { planets, ccLevel: 5 - (i % 2), customsCodeExpertise: i + 1 }));
  const systems = [1, 2, 3, 4, 5].map((id) =>
    lowsecSystem(id, Array.from({ length: 10 }, (_, i) => data.planetTypes[(id + i) % 8]!.typeId)));
  const tax = systems.flatMap((s) => s.planets.map((p): [number, number] => [p.id, 0.05 + p.index / 1000]));

  it("is the same whatever order its input comes in", () => {
    const shuffled = <T,>(list: T[], step: number) => list.map((_, i) => list[(i * step + 1) % list.length]!);
    const plan = buildPlan(input({}, { data, characters, systems, tax }));
    const again = buildPlan({
      ...input({}, {
        data: { ...data, products: shuffled(data.products, 5), planetTypes: shuffled(data.planetTypes, 3) },
        characters: shuffled(characters, 3), tax,
        systems: systems.map((s) => ({ ...s, planets: shuffled(s.planets, 3) })),
      }),
      seller: characters[0]!,
    });
    expect(chainSlots(plan).length).toBeGreaterThan(5);
    expect(again).toEqual(plan);
  });

  it("builds in well under a second", () => {
    const i = input({}, { data, characters, systems, tax });
    const start = performance.now();
    const plan = buildPlan(i);
    const took = performance.now() - start;
    expect(slotsOf(plan)).toHaveLength(21);
    expect(took).toBeLessThan(500);
  });
});

describe("a chain's extraction planets", () => {
  const PLANET_B = 103;
  /** The market with another planet type, which yields one raw of the refined AB chain. */
  const withType = (rawId: number): PiMarketData => {
    const data = marketData(withPrices(PRODUCTS, PRICES));
    return {
      ...data,
      planetTypes: [...data.planetTypes, { typeId: PLANET_B, name: "Lava" }],
      products: data.products.map((p) => (p.typeId === rawId ? { ...p, planetTypeIds: [...p.planetTypeIds, PLANET_B] } : p)),
    };
  };
  const planFor = (data: PiMarketData, types: number[]) => buildPlan(input({}, { data, systems: [lowsecSystem(1, types)] }));
  const three = Array(3).fill(PLANET_AB);

  it("may be of any type that yields what a stage needs", () => {
    const data = withType(RB);
    const plan = planFor(data, [...three, PLANET_B]);
    expect(made(chainSlots(plan))).toEqual([XAB, PA, PA, PB, PB]);
    expect(new Set(slotsOf(plan).map((s) => s.place?.planetId ?? null))).toEqual(new Set([null, 101, 102, 103, 104]));
    const without = planFor(data, three);
    expect(chainSlots(without)).toEqual([]);
    expect(plan.totals.profitPerDay).toBeGreaterThan(without.totals.profitPerDay);
  });

  it("leave the versatile planets to the stage that needs them", () => {
    // Only the AB planets yield B, so the planet that yields A alone must go to processed A.
    for (const types of [[...three, PLANET_B], [PLANET_B, ...three]]) {
      expect(made(chainSlots(planFor(withType(RA), types))).sort()).toEqual([PA, PA, PB, PB, XAB]);
    }
  });
});

describe("a chain that is too big", () => {
  it("is named with the planets it needs, when it is the best", () => {
    // At 9,000: one specialized factory, 2 + 2 refined, 84,480 A (8 planets), 42,240 B and C (4 each).
    const prices: Prices = { ...PRICES, [SP2]: at(200_000) };
    const plan = buildPlan(input(prices, { systems: twoTypes }));
    expect(warning(plan, "chainTooBig")).toEqual([{ kind: "chainTooBig", productId: SP2, planets: 21 }]);
    // The next best still gets its place.
    expect(chainSlots(plan, XAC)).toHaveLength(5);
  });

  it("is not named when it fits, loses money, or is more than the market takes", () => {
    const tooBig = (sp2: Partial<PiPrice>, over: Over) =>
      warning(buildPlan(input({ ...PRICES, [SP2]: sp2 }, over)), "chainTooBig");
    const room: Over = {
      systems: [lowsecSystem(1, [...Array(12).fill(PLANET_AB), ...Array(4).fill(PLANET_C)])],
      characters: [plannerCharacter(1, "Alice", { planets: 21 })],
    };
    expect(tooBig(at(200_000), room)).toEqual([]);
    expect(tooBig(at(1), { systems: twoTypes })).toEqual([]);
    expect(tooBig(at(200_000, { buyVolume: 1 }), { systems: twoTypes })).toEqual([]);
  });
});

describe("when chains lack planets and single extraction does not pay", () => {
  // Processed goods and refined AB sell for less than their export tax.
  const prices: Prices = { ...PRICES, [PA]: at(10), [PB]: at(10), [PC]: at(10), [XAB]: at(10) };

  it("says so when no chain fits", () => {
    const plan = buildPlan(input(prices, { systems: [lowsecSystem(1, [PLANET_AB, PLANET_AB, PLANET_C])] }));
    expect(slotsOf(plan)).toEqual([]);
    expect(warning(plan, "extractionFull")).toEqual([{ kind: "extractionFull", unusedSlots: 5 }]);
    expect(warning(plan, "chainTooBig")).toEqual([{ kind: "chainTooBig", productId: XAC, planets: 5 }]);
  });

  it("says so when the first chain used the planets up", () => {
    const characters = [plannerCharacter(1, "Alice", { planets: 10 })];
    const plan = buildPlan(input(prices, { systems: twoTypes, characters }));
    expect(chainSlots(plan, XAC)).toHaveLength(5);
    expect(warning(plan, "extractionFull")).toEqual([{ kind: "extractionFull", unusedSlots: 5 }]);
    expect(warning(plan, "chainTooBig")).toEqual([]);
  });
});

describe("hauling", () => {
  it("counts what the chain ships, not what a planet could", () => {
    // At level 4 a third refined factory is needed per input, and runs part-time.
    const systems = [lowsecSystem(1, [...Array(20).fill(PLANET_AB), ...Array(10).fill(PLANET_C)])];
    const characters = [
      plannerCharacter(1, "Alice", { planets: 1 }),
      plannerCharacter(2, "Bob", { planets: 40, customsCodeExpertise: 4, ccLevel: 4 }),
    ];
    const plan = buildPlan(input({ ...PRICES, [XAB]: at(1), [XAC]: at(1), [SP2]: at(200_000) }, { systems, characters }));
    const slots = slotsOf(plan);
    const sum = (of: (s: PlanSlot) => number) => slots.reduce((total, s) => total + of(s), 0);
    expect(plan.totals.haulInM3).toBeCloseTo(sum((s) => s.haulInM3), 6);
    expect(plan.totals.haulOutM3).toBeCloseTo(sum((s) => s.haulOutM3), 6);
    expect(plan.totals.haulInM3).toBeLessThan(sum((s) => s.result.haulInM3));
    expect(plan.totals.haulOutM3).toBeLessThan(sum((s) => s.result.haulOutM3));
    // The refined AB factories together ship the 5,280 a day the specialized one takes.
    const refined = slots.filter((s) => s.result.spec.productId === XAB);
    expect(refined.reduce((total, s) => total + s.haulOutM3, 0)).toBeCloseTo(5_280 * 3 * 0.75, 4);
    expect(refined.reduce((total, s) => total + s.haulInM3, 0)).toBeCloseTo(84_480 * 3 * 0.19, 4);
  });

  it("is the setup's own for a slot outside a chain", () => {
    const [slot] = slotsOf(buildPlan(input(PRICES, { systems: [lowsecSystem(1, [PLANET_C])] })));
    expect(slot!.chainProductId).toBeNull();
    expect([slot!.haulInM3, slot!.haulOutM3]).toEqual([slot!.result.haulInM3, slot!.result.haulOutM3]);
  });
});
