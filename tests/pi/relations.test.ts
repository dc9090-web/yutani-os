import { describe, expect, it } from "vitest";
import { inputsOf, priceFor, producible, spreadPct, usedIn } from "../../src/lib/pi/relations.js";
import type { PiProduct } from "../../src/lib/pi/types.js";

const W = 1, E = 2, X = 3, WATER = 11, ELECTROLYTES = 12, XP = 13, COOLANT = 21, MIX = 22;

const raw = (typeId: number, planetTypeIds: number[]): PiProduct => ({
  typeId, name: `raw ${typeId}`, tier: 0, volume: null, recipe: null, planetTypeIds, price: null,
});
const made = (typeId: number, tier: 1 | 2, inputs: number[]): PiProduct => ({
  typeId, name: `made ${typeId}`, tier, volume: null,
  recipe: { cycleSeconds: 3600, outputQuantity: 5, inputs: inputs.map((id) => ({ typeId: id, quantity: 40 })) },
  planetTypeIds: [], price: null,
});

// Listed with products before their inputs, so producibility cannot depend on list order.
const ps: PiProduct[] = [
  made(COOLANT, 2, [ELECTROLYTES, WATER]),
  made(MIX, 2, [WATER, XP]),
  made(WATER, 1, [W]),
  made(ELECTROLYTES, 1, [E]),
  made(XP, 1, [X]),
  raw(W, [11, 2016]),
  raw(E, [2016]),
  raw(X, [13]),
];

describe("inputsOf and usedIn", () => {
  it("gives direct inputs in recipe order, none for raw or unknown", () => {
    expect(inputsOf(ps, COOLANT)).toEqual([ELECTROLYTES, WATER]);
    expect(inputsOf(ps, W)).toEqual([]);
    expect(inputsOf(ps, 999)).toEqual([]);
  });

  it("gives the products that list a type as an input", () => {
    expect(usedIn(ps, WATER).sort()).toEqual([COOLANT, MIX].sort());
    expect(usedIn(ps, COOLANT)).toEqual([]);
  });
});

describe("producible", () => {
  it("follows recipes down to the enabled planet types", () => {
    expect(producible(ps, new Set([2016]))).toEqual(new Set([W, E, WATER, ELECTROLYTES, COOLANT]));
    expect(producible(ps, new Set([11]))).toEqual(new Set([W, WATER])); // Coolant needs Electrolytes
    expect(producible(ps, new Set([11, 13])).has(MIX)).toBe(true); // needs two planet types
    expect(producible(ps, new Set())).toEqual(new Set());
  });

  it("leaves out a product with an unknown input", () => {
    expect(producible([...ps, made(30, 2, [WATER, 999])], new Set([2016])).has(30)).toBe(false);
  });

  it("leaves out a recipe that lists no inputs", () => {
    expect(producible([...ps, made(50, 1, [])], new Set([2016])).has(50)).toBe(false);
  });

  it("terminates on a cycle and leaves it out when nothing raw feeds it", () => {
    const cyclic = [...ps, made(40, 2, [41]), made(41, 2, [40]), made(42, 2, [42])];
    const got = producible(cyclic, new Set([2016]));
    expect([40, 41, 42].filter((id) => got.has(id))).toEqual([]);
    expect(got.has(COOLANT)).toBe(true);
  });
});

describe("price arithmetic", () => {
  const p = (sell: number | null, buy: number | null) => ({
    sell, buy, sellPercentile: null, buyPercentile: null, sellVolume: null, buyVolume: null,
    sellOrders: null, buyOrders: null, jitaAt: "2026-12-23T10:00:00.000Z",
  });

  it("picks the price for a mode, split needing both sides", () => {
    expect(priceFor(p(120, 100), "sell")).toBe(120);
    expect(priceFor(p(120, 100), "buy")).toBe(100);
    expect(priceFor(p(120, 100), "split")).toBe(110);
    expect(priceFor(p(120, null), "split")).toBeNull();
    expect(priceFor(p(null, 100), "split")).toBeNull();
    expect(priceFor(p(120, null), "sell")).toBe(120);
    expect(priceFor(null, "sell")).toBeNull();
  });

  it("gives the spread as a percentage of the sell price", () => {
    expect(spreadPct(p(200, 150))).toBe(25);
    expect(spreadPct(p(200, null))).toBeNull();
    expect(spreadPct(p(null, 150))).toBeNull();
    expect(spreadPct(null)).toBeNull();
  });
});
