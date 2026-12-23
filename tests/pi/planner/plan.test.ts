import { describe, expect, it } from "vitest";
import { indexProducts } from "../../../src/lib/pi/planner/fit.js";
import type { ObservationIndex } from "../../../src/lib/pi/planner/observations.js";
import {
  buildPlan, capUnits, type Plan, type PlanInput, type PlanSlot, type PlanWarning,
} from "../../../src/lib/pi/planner/plan.js";
import { DEFAULT_SETTINGS, type PlannerSettings } from "../../../src/lib/pi/planner/settings.js";
import { economicsFor, evaluateSetup, listSetups, type SetupResult } from "../../../src/lib/pi/planner/setups.js";
import { extractionOptions } from "../../../src/lib/pi/planner/systems.js";
import type { PiMarketData, PiPrice, PiSystem, PlannerCharacter } from "../../../src/lib/pi/types.js";
import {
  fullSizeMarket, lowsecSystem, marketData, PA, PB, PC, PLANET_AB, PLANET_C, plannerCharacter, PRODUCTS, RA, RB,
  SP2, withPrices, XAB, XAC,
} from "./fixtures.js";

type Prices = Record<number, Partial<PiPrice>>;

const PLENTY = 1e12;
/** The same price and an endless book on both sides. */
const at = (price: number, over: Partial<PiPrice> = {}): Partial<PiPrice> => ({
  buyPercentile: price, sellPercentile: price, buyVolume: PLENTY, sellVolume: PLENTY, ...over,
});

/** On a PLANET_AB: refined AB, then processed A, then processed B. No factory can buy its inputs. */
const EXTRACT: Prices = {
  [PA]: at(400, { sellPercentile: null }),
  [PB]: at(390, { sellPercentile: null }),
  [XAB]: at(11_000, { sellPercentile: null }),
};
/** Refined AC earns more than refined AB in a factory; the specialized product has no price. */
const FACTORY: Prices = { [PA]: at(400), [PB]: at(400), [PC]: at(400), [XAB]: at(11_000), [XAC]: at(12_000) };

/** Inputs so dear that a refined AB factory earns a little less than extracting refined AB. */
const DEAR_INPUTS: Prices = {
  [PA]: at(400, { sellPercentile: 520 }), [PB]: at(400, { sellPercentile: 520 }), [XAB]: at(11_000),
};

const alice = plannerCharacter(1, "Alice");
const bob = plannerCharacter(2, "Bob");

interface Over {
  settings?: Partial<PlannerSettings>;
  characters?: PlannerCharacter[];
  systems?: PiSystem[];
  tax?: [number, number][];
  rate?: [string, number][];
  data?: PiMarketData;
}

function input(prices: Prices, over: Over = {}): PlanInput {
  const data = over.data ?? marketData(withPrices(PRODUCTS, prices));
  const characters = over.characters ?? [alice];
  const obs: ObservationIndex = { tax: new Map(over.tax), rate: new Map(over.rate) };
  return {
    data, index: indexProducts(data.products), settings: { ...DEFAULT_SETTINGS, shareCap: 1, ...over.settings },
    characters, seller: characters[0] ?? alice, obs, systems: over.systems ?? [],
  };
}

const slotsOf = (plan: Plan): PlanSlot[] => plan.characters.flatMap((c) => c.slots);
const made = (plan: Plan) => slotsOf(plan).map((s) => s.result.spec.productId);
const kinds = (plan: Plan) => plan.warnings.map((w) => w.kind);
const warning = <K extends PlanWarning["kind"]>(plan: Plan, kind: K) =>
  plan.warnings.filter((w): w is Extract<PlanWarning, { kind: K }> => w.kind === kind);

/** One setup on its own, as the plan should see it for Alice. */
function alone(i: PlanInput, id: string): SetupResult {
  const spec = listSetups(i.data).find((s) => s.id === id)!;
  return evaluateSetup(spec, i.index, i.data, economicsFor(spec.kind, i.settings, i.seller, alice))!;
}

const two = { characters: [plannerCharacter(1, "Alice", { planets: 2 })] };
const twoAB = [lowsecSystem(1, [PLANET_AB, PLANET_AB])];

describe("capUnits", () => {
  const book = withPrices(PRODUCTS, { [PA]: { buyVolume: 1000, sellVolume: 4000 }, [PB]: { buyVolume: 0 } });
  const pa = book.find((p) => p.typeId === PA)!;
  const pb = book.find((p) => p.typeId === PB)!;

  it("takes the share of the side the spec names", () => {
    const instant = DEFAULT_SETTINGS;
    const orders: PlannerSettings = { ...DEFAULT_SETTINGS, selling: "orders" };
    expect(capUnits(pa, instant, "sold")).toBe(50);
    expect(capUnits(pa, instant, "bought")).toBe(200);
    expect(capUnits(pa, orders, "sold")).toBe(200);
    expect(capUnits(pa, orders, "bought")).toBe(50);
  });

  it("is null for an empty, unknown or missing book", () => {
    expect(capUnits(pb, DEFAULT_SETTINGS, "sold")).toBeNull();
    expect(capUnits(pb, DEFAULT_SETTINGS, "bought")).toBeNull();
    expect(capUnits(PRODUCTS[3]!, DEFAULT_SETTINGS, "sold")).toBeNull();
  });
});

describe("the share cap", () => {
  for (const [selling, limited, other] of [
    ["instant", "buyVolume", "sellVolume"],
    ["orders", "sellVolume", "buyVolume"],
  ] as const) {
    it(`diverts the second planet to the next product, ${selling}: output against ${limited}`, () => {
      // In orders mode inputs would be bought at the buy price, so take that away there.
      const noInputs = selling === "instant" ? { sellPercentile: null } : { buyPercentile: null };
      const prices = (book: number): Prices => ({
        [PA]: at(400, noInputs), [PB]: at(390, noInputs),
        [XAB]: at(11_000, { ...noInputs, [limited]: book, [other]: 1 }),
      });
      const over: Over = { ...two, systems: twoAB, settings: { selling } };
      const perReset = alone(input(prices(1), over), `x:${XAB}:${PLANET_AB}`).outputPerDay * 3;

      const roomForOne = buildPlan(input(prices(perReset * 1.99), over));
      expect(made(roomForOne)).toEqual([XAB, PA]);
      expect(warning(roomForOne, "shareCap")).toEqual([{ kind: "shareCap", productId: XAB, side: "sold" }]);

      // Exactly the cap is allowed.
      const roomForTwo = buildPlan(input(prices(perReset * 2), over));
      expect(made(roomForTwo)).toEqual([XAB, XAB]);
      expect(warning(roomForTwo, "shareCap")).toEqual([]);
    });
  }

  for (const [selling, limited, other] of [
    ["instant", "sellVolume", "buyVolume"],
    ["orders", "buyVolume", "sellVolume"],
  ] as const) {
    it(`diverts the second planet to the next product, ${selling}: input against ${limited}`, () => {
      const prices = (book: number): Prices => ({ ...FACTORY, [PC]: at(400, { [limited]: book, [other]: 1 }) });
      const over: Over = { ...two, settings: { selling } };
      const perReset = alone(input(prices(1), over), `f:${XAC}:1`).inputsPerDay.find((i) => i.typeId === PC)!.units * 3;

      const plan = buildPlan(input(prices(perReset * 1.99), over));
      expect(made(plan)).toEqual([XAC, XAB]);
      expect(warning(plan, "shareCap")).toEqual([{ kind: "shareCap", productId: PC, side: "bought" }]);
      expect(made(buildPlan(input(prices(perReset * 2), over)))).toEqual([XAC, XAC]);
    });
  }

  it("is shared by all characters and counted per reset", () => {
    const over = (resetDays: number): Over => ({ characters: [alice, bob], settings: { resetDays } });
    const oneDay = alone(input(FACTORY, over(1)), `f:${XAC}:1`).outputPerDay;
    const prices: Prices = { ...FACTORY, [XAB]: {}, [XAC]: at(12_000, { buyVolume: oneDay * 3 }) };
    expect(made(buildPlan(input(prices, over(1))))).toHaveLength(3);
    const threeDays = buildPlan(input(prices, over(3)));
    const sold = slotsOf(threeDays).reduce((sum, s) => sum + s.result.outputPerDay * 3, 0);
    expect(sold).toBeLessThanOrEqual(oneDay * 3 * (1 + 1e-9));
    expect(made(threeDays).length).toBeLessThan(3);
  });

  it("says slots are empty because of the cap", () => {
    const prices: Prices = { ...FACTORY, [XAB]: {}, [XAC]: at(12_000, { buyVolume: 1 }) };
    const plan = buildPlan(input(prices));
    expect(plan.characters[0]).toMatchObject({ slots: [], empty: 5 });
    expect(warning(plan, "emptySlots")).toEqual([{ kind: "emptySlots", count: 5, reason: "capReached" }]);
  });

  it("is not why slots are empty when the planets ran out", () => {
    // Refined AB is refused, so processed A takes the only planet: no cap would fill the other four.
    const systems = [lowsecSystem(1, [PLANET_AB])];
    const prices: Prices = { ...EXTRACT, [XAB]: at(11_000, { sellPercentile: null, buyVolume: 1 }) };
    const plan = buildPlan(input(prices, { systems }));
    expect(made(plan)).toEqual([PA]);
    expect(kinds(plan)).toContain("shareCap");
    expect(warning(plan, "emptySlots")).toEqual([{ kind: "emptySlots", count: 4, reason: "nothingProfits" }]);
    expect(warning(buildPlan(input(EXTRACT, { systems })), "emptySlots"))
      .toEqual([{ kind: "emptySlots", count: 4, reason: "nothingProfits" }]);
  });
});

describe("a product with no units on the needed side", () => {
  for (const volume of [null, 0]) {
    it(`is refused and named when the volume is ${volume}`, () => {
      const sold = buildPlan(input({ ...FACTORY, [XAC]: at(12_000, { buyVolume: volume }) }));
      expect(new Set(made(sold))).toEqual(new Set([XAB]));
      expect(warning(sold, "noBook")).toEqual([{ kind: "noBook", productId: XAC }]);

      const bought = buildPlan(input({ ...FACTORY, [PC]: at(400, { sellVolume: volume }) }));
      expect(new Set(made(bought))).toEqual(new Set([XAB]));
      expect(warning(bought, "noBook")).toEqual([{ kind: "noBook", productId: PC }]);
      expect(warning(bought, "shareCap")).toEqual([]);
    });
  }

  it("is not named when its setup would lose money anyway", () => {
    const plan = buildPlan(input({ ...FACTORY, [XAC]: at(1, { buyVolume: null }) }));
    expect(warning(plan, "noBook")).toEqual([]);
  });
});

describe("extraction planets", () => {
  it("never hold two of the characters' colonies", () => {
    const characters = [alice, bob];
    const plan = buildPlan(input(EXTRACT, { characters, systems: [lowsecSystem(1, Array(7).fill(PLANET_AB))] }));
    const ids = slotsOf(plan).map((s) => s.place!.planetId);
    expect(ids).toHaveLength(7);
    expect(new Set(ids).size).toBe(7);
  });

  it("run out with 21 slots and one 8-planet system", () => {
    const characters = [6, 5, 5, 5].map((planets, i) => plannerCharacter(i + 1, `C${i + 1}`, { planets }));
    const systems = [lowsecSystem(1, Array(8).fill(PLANET_AB))];

    const alone8 = buildPlan(input(EXTRACT, { characters, systems }));
    expect(slotsOf(alone8)).toHaveLength(8);
    expect(warning(alone8, "extractionFull")).toEqual([{ kind: "extractionFull", unusedSlots: 13 }]);
    expect(warning(alone8, "emptySlots")).toEqual([{ kind: "emptySlots", count: 13, reason: "nothingProfits" }]);

    // The factories come after the better-paid extraction and take the slots left.
    const filled = buildPlan(input(DEAR_INPUTS, { characters, systems }));
    expect(slotsOf(filled).filter((s) => s.place !== null)).toHaveLength(8);
    expect(slotsOf(filled).filter((s) => s.place === null)).toHaveLength(13);
    expect(kinds(filled)).toContain("extractionFull");
    expect(kinds(filled)).not.toContain("emptySlots");
  });

  it("run out for a single character too, whatever a worthless planet leaves free", () => {
    const systems = [lowsecSystem(1, [PLANET_AB, PLANET_AB, PLANET_C])];
    const plan = buildPlan(input({ ...EXTRACT, [PC]: at(1, { sellPercentile: null }) }, { systems }));
    expect(warning(plan, "extractionFull")).toEqual([{ kind: "extractionFull", unusedSlots: 3 }]);
  });

  it("have not run out when the slots and the planets match", () => {
    expect(kinds(buildPlan(input(EXTRACT, { ...two, systems: twoAB })))).toEqual(["missingPrice", "assumedRate", "assumedTax"]);
  });

  it("go to the lowest Customs Code Expertise on a tie, then by name", () => {
    const characters = [
      plannerCharacter(1, "Alice", { planets: 1, customsCodeExpertise: 5 }),
      plannerCharacter(2, "Zoe", { planets: 1, customsCodeExpertise: 2 }),
      plannerCharacter(3, "Carl", { planets: 1, customsCodeExpertise: 4 }),
      plannerCharacter(4, "Bob", { planets: 1, customsCodeExpertise: 4 }),
    ];
    const owners = (count: number) =>
      buildPlan(input(EXTRACT, { characters, systems: [lowsecSystem(1, Array(count).fill(PLANET_AB))] }))
        .characters.filter((c) => c.slots.length > 0).map((c) => c.character.name);
    expect(owners(1)).toEqual(["Zoe"]);
    expect(owners(2)).toEqual(["Bob", "Zoe"]);
    expect(owners(3)).toEqual(["Bob", "Carl", "Zoe"]);
  });

  it("are evaluated at the owner's command center level", () => {
    const low = plannerCharacter(2, "Bob", { ccLevel: 3 });
    const i = input(EXTRACT, { characters: [plannerCharacter(1, "Alice", { planets: 1 }), low], systems: twoAB });
    const plan = buildPlan(i);
    for (const { character, slots } of plan.characters) {
      const planet = twoAB[0]!.planets.find((p) => p.id === slots[0]!.place!.planetId)!;
      expect(slots[0]!.result).toEqual(extractionOptions(planet, { ...i, owner: character })[0]);
    }
    expect(plan.characters[0]!.slots[0]!.profit).toBeGreaterThan(plan.characters[1]!.slots[0]!.profit);
  });

  it("are taken in the order of the chosen systems, then by index, when they earn the same", () => {
    const [one, other] = [lowsecSystem(1, [PLANET_AB, PLANET_AB]), lowsecSystem(2, [PLANET_AB, PLANET_AB])];
    const characters = [plannerCharacter(1, "Alice", { planets: 3 })];
    const places = (systems: PiSystem[]) =>
      slotsOf(buildPlan(input(EXTRACT, { characters, systems }))).map((s) => s.place!.planetId);
    expect(places([one, other])).toEqual([101, 102, 201]);
    expect(places([other, one])).toEqual([201, 202, 101]);
  });

  it("use what was observed on them", () => {
    const i = input(EXTRACT, {
      characters: [plannerCharacter(1, "Alice", { planets: 1 })], systems: twoAB,
      tax: [[102, 0.01]], rate: [[`102:${RA}`, 2000], [`102:${RB}`, 2000]],
    });
    const plan = buildPlan(i);
    expect(slotsOf(plan)[0]!.place).toEqual({ systemId: 1, planetId: 102 });
    expect(kinds(plan)).not.toContain("assumedRate");
    expect(kinds(plan)).not.toContain("assumedTax");
  });
});

describe("factories", () => {
  it("fill the slots when no system is chosen", () => {
    const plan = buildPlan(input(FACTORY));
    expect(kinds(plan)).toContain("noSystem");
    expect(kinds(plan)).not.toContain("extractionFull");
    expect(slotsOf(plan)).toHaveLength(5);
    expect(slotsOf(plan).every((s) => s.result.spec.kind === "factory" && s.place === null)).toBe(true);
  });

  it("are evaluated at each character's own customs rate", () => {
    const novice = plannerCharacter(2, "Bob", { customsCodeExpertise: 0 });
    const i = input(FACTORY, { characters: [alice, novice] });
    for (const { character, slots } of buildPlan(i).characters) {
      const { spec } = slots[0]!.result;
      const eco = economicsFor("factory", i.settings, i.seller, character);
      expect(slots[0]!.result).toEqual(evaluateSetup(spec, i.index, i.data, eco));
      expect(slots[0]!.profit).toBe(slots[0]!.result.profit);
    }
  });
});

describe("the plan", () => {
  it("leaves every slot empty when everything loses money", () => {
    const prices: Prices = Object.fromEntries([PA, PB, PC, XAB, XAC, SP2].map((id) => [id, at(1)]));
    const plan = buildPlan(input(prices, { characters: [alice, bob], systems: twoAB }));
    expect(plan.characters.map((c) => [c.slots.length, c.empty])).toEqual([[0, 5], [0, 5]]);
    expect(plan.warnings).toEqual([{ kind: "emptySlots", count: 10, reason: "nothingProfits" }]);
    expect(plan.totals).toEqual({
      profitPerDay: 0, profitPerMonth: 0, setupCost: 0, haulInM3: 0, haulOutM3: 0, workingCapital: 0,
    });
  });

  it("gives no slots to a character without planets", () => {
    const plan = buildPlan(input(FACTORY, { characters: [plannerCharacter(1, "Alice", { planets: 0 }), bob] }));
    expect(plan.characters[0]).toMatchObject({ slots: [], empty: 0 });
    expect(plan.characters[1]!.slots).toHaveLength(5);
  });

  it("copes with no characters", () => {
    expect(buildPlan(input(FACTORY, { characters: [], systems: twoAB })).characters).toEqual([]);
  });

  it("totals the slots", () => {
    const plan = buildPlan(input(FACTORY, { characters: [alice, bob], systems: twoAB }));
    const slots = slotsOf(plan);
    const sum = (of: (s: PlanSlot) => number) => slots.reduce((total, s) => total + of(s), 0);
    expect(slots).toHaveLength(10);
    expect(plan.totals.profitPerDay).toBeCloseTo(sum((s) => s.profit), 4);
    expect(plan.totals.profitPerMonth).toBeCloseTo(30 * sum((s) => s.profit), 4);
    expect(plan.totals.setupCost).toBe(sum((s) => s.result.fit.cost));
    expect(plan.totals.haulInM3).toBeCloseTo(sum((s) => s.result.haulInM3), 6);
    expect(plan.totals.haulOutM3).toBeCloseTo(sum((s) => s.result.haulOutM3), 6);
    expect(plan.totals.workingCapital).toBeCloseTo(sum((s) => s.result.workingCapital), 4);
  });

  it("counts each setup left out for a missing price once", () => {
    // Without a price for Processed C: its extraction, and the factory for refined AC. Without one
    // for the specialized product: both of its factories.
    const prices: Prices = { ...FACTORY, [PC]: {} };
    const count = (systems: PiSystem[]) =>
      warning(buildPlan(input(prices, { characters: [alice, bob], systems })), "missingPrice");
    expect(count([lowsecSystem(1, [PLANET_C, PLANET_C])])).toEqual([{ kind: "missingPrice", count: 4 }]);
    // Extraction counts only for planet types on offer.
    expect(count([])).toEqual([{ kind: "missingPrice", count: 3 }]);
  });

  it("does not blame a price when a setup does not fit the command center", () => {
    const prices: Prices = { ...FACTORY, [SP2]: at(100_000) };
    const plan = buildPlan(input(prices, { characters: [plannerCharacter(1, "Alice", { ccLevel: 0 })] }));
    expect(kinds(plan)).toEqual(["noSystem", "emptySlots"]);
  });

  it("notes a product it both sells and buys", () => {
    // One reset of one specialized factory (4,752) fits the book; it buys refined AB and AC.
    const plan = buildPlan(input({ ...FACTORY, [SP2]: at(130_000, { buyVolume: 5_000 }) }));
    expect(made(plan)).toEqual([SP2, XAC, XAC, XAC, XAC]);
    expect(warning(plan, "sellsAndBuys")).toEqual([{ kind: "sellsAndBuys", productId: XAC }]);
  });

  it("counts the slots that rest on an assumed rate or tax", () => {
    const plan = buildPlan(input(DEAR_INPUTS, { systems: twoAB, tax: [[101, 0.1]] }));
    expect(slotsOf(plan).map((s) => s.place?.planetId ?? null)).toEqual([101, 102, null, null, null]);
    expect(warning(plan, "assumedRate")).toEqual([{ kind: "assumedRate", slots: 2 }]);
    expect(warning(plan, "assumedTax")).toEqual([{ kind: "assumedTax", slots: 4 }]);
  });

  it("is the same whatever order its input comes in", () => {
    const data = fullSizeMarket();
    const characters = [
      plannerCharacter(1, "Alice", { planets: 6 }), plannerCharacter(2, "Bob", { customsCodeExpertise: 3 }),
      plannerCharacter(3, "Carl", { ccLevel: 4 }), plannerCharacter(4, "Dora"),
    ];
    const systems = [1, 2].map((id) => lowsecSystem(id, data.planetTypes.map((t) => t.typeId)));
    const settings = { shareCap: 0.05 };
    const plan = buildPlan({ ...input({}, { data, characters, systems, settings }), seller: characters[0]! });
    const shuffled = <T,>(list: T[], step: number) => list.map((_, i) => list[(i * step + 1) % list.length]!);
    const again = buildPlan({
      ...input({}, {
        data: { ...data, products: shuffled(data.products, 5), planetTypes: shuffled(data.planetTypes, 3) },
        characters: shuffled(characters, 3), settings,
        systems: systems.map((s) => ({ ...s, planets: shuffled(s.planets, 3) })),
      }),
      seller: characters[0]!,
    });
    expect(slotsOf(plan).length).toBeGreaterThan(10);
    expect(new Set(slotsOf(plan).map((s) => s.result.spec.kind)).size).toBe(2);
    expect(again).toEqual(plan);
  });

  it("builds for 4 characters, 21 slots and 50 planets in well under a second", () => {
    const data = fullSizeMarket();
    const characters = [6, 5, 5, 5].map((planets, i) =>
      plannerCharacter(i + 1, `C${i + 1}`, { planets, ccLevel: 5 - (i % 2), customsCodeExpertise: i + 1 }));
    const systems = [1, 2, 3, 4, 5].map((id) =>
      lowsecSystem(id, Array.from({ length: 10 }, (_, i) => data.planetTypes[(id + i) % 8]!.typeId)));
    // Every planet observed, so none can share another's figures.
    const tax = systems.flatMap((s) => s.planets.map((p): [number, number] => [p.id, 0.05 + p.index / 1000]));
    const i = input({}, { data, characters, systems, tax, settings: { shareCap: 0.05 } });
    expect(listSetups(data).filter((s) => s.kind === "factory")).toHaveLength(74);
    const start = performance.now();
    const plan = buildPlan(i);
    const took = performance.now() - start;
    expect(slotsOf(plan)).toHaveLength(21);
    expect(took).toBeLessThan(500);
  });
});
