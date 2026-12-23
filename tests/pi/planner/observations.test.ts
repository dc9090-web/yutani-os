import { describe, it, expect } from "vitest";
import { indexObservations, parseObservationWrite, rateAtReference, withColonyReadings } from "../../../src/lib/pi/planner/observations.js";

const planet = (value: unknown, extra: object = {}) => ({ kind: "planet", planetId: 40_000_001, value, ...extra });
const resource = (value: unknown, extra: object = {}) =>
  ({ kind: "resource", planetId: 40_000_001, typeId: 2268, value, ...extra });
const TAX = { customsTax: 0.05, npcOffice: false };
const READING = { unitsPerHour: 520, heads: 2, programHours: 336 };

describe("rateAtReference", () => {
  it("scales a short program down to the 3-day rate (the owner's Uedama reading)", () => {
    const rate = rateAtReference({ unitsPerHour: 17_570, heads: 5, programHours: 1 });
    expect(Math.abs(rate - 1_556)).toBeLessThanOrEqual(1);
  });

  it("scales a long program up to the 3-day rate", () => {
    expect(Math.abs(rateAtReference(READING) - 638)).toBeLessThanOrEqual(1);
  });

  it("is units per head for a 3-day program", () => {
    expect(rateAtReference({ unitsPerHour: 9_000, heads: 4, programHours: 72 })).toBe(2_250);
  });
});

describe("parseObservationWrite", () => {
  it("accepts a tax and an extraction reading, dropping unknown fields", () => {
    expect(parseObservationWrite(planet({ ...TAX, junk: 1 }, { junk: 2 })))
      .toEqual({ kind: "planet", planetId: 40_000_001, value: TAX });
    expect(parseObservationWrite(resource(READING)))
      .toEqual({ kind: "resource", planetId: 40_000_001, typeId: 2268, value: READING });
  });

  it("accepts the ends of every range", () => {
    for (const customsTax of [0, 1]) expect(parseObservationWrite(planet({ customsTax, npcOffice: false }))).not.toBeNull();
    for (const patch of [{ heads: 1 }, { heads: 10 }, { programHours: 1 }, { programHours: 336 }, { unitsPerHour: 1e9 }]) {
      expect(parseObservationWrite(resource({ ...READING, ...patch }))).not.toBeNull();
    }
  });

  it("accepts a null value, which clears", () => {
    expect(parseObservationWrite(planet(null))).toEqual({ kind: "planet", planetId: 40_000_001, value: null });
    expect(parseObservationWrite(resource(null))).toEqual({ kind: "resource", planetId: 40_000_001, typeId: 2268, value: null });
  });

  it("stores the NPC rate for an NPC office whatever was sent", () => {
    for (const customsTax of [0.01, 2.5, "x", undefined]) {
      expect(parseObservationWrite(planet({ customsTax, npcOffice: true })))
        .toEqual({ kind: "planet", planetId: 40_000_001, value: { customsTax: 0.17, npcOffice: true } });
    }
  });

  it.each<[string, unknown]>([
    ["no heads", resource({ ...READING, heads: 0 })],
    ["eleven heads", resource({ ...READING, heads: 11 })],
    ["half a head", resource({ ...READING, heads: 2.5 })],
    ["no units", resource({ ...READING, unitsPerHour: 0 })],
    ["units past the bound", resource({ ...READING, unitsPerHour: 1e9 + 1 })],
    ["infinite units", resource({ ...READING, unitsPerHour: Infinity })],
    ["a program under an hour", resource({ ...READING, programHours: 0.5 })],
    ["a program over 14 days", resource({ ...READING, programHours: 400 })],
    ["text for units", resource({ ...READING, unitsPerHour: "520" })],
    ["text for heads", resource({ ...READING, heads: "2" })],
    ["a negative tax", planet({ ...TAX, customsTax: -0.1 })],
    ["a 250% tax", planet({ ...TAX, customsTax: 2.5 })],
    ["text for tax", planet({ ...TAX, customsTax: "0.05" })],
    ["NaN tax", planet({ ...TAX, customsTax: NaN })],
    ["no npcOffice", planet({ customsTax: 0.05 })],
    ["a missing value", { kind: "planet", planetId: 1 }],
    ["a value that is not an object", planet(0.05)],
    ["an unknown kind", { kind: "moon", planetId: 1, value: null }],
    ["a missing planetId", { kind: "planet", value: TAX }],
    ["a text planetId", planet(TAX, { planetId: "1" })],
    ["a planetId past the column's range", planet(TAX, { planetId: 3_000_000_000 })],
    ["a resource without a typeId", { kind: "resource", planetId: 1, value: READING }],
    ["a fractional typeId", resource(READING, { typeId: 1.5 })],
    ["null", null],
    ["text", "planet"],
    ["an array", []],
  ])("rejects %s", (_, body) => {
    expect(parseObservationWrite(body)).toBeNull();
  });
});

describe("withColonyReadings", () => {
  it("replaces a typed reading only on the same planet and resource", () => {
    const typed = (planetId: number, typeId: number) => ({ planetId, typeId, ...READING });
    const measured = { ...typed(7, 2268), unitsPerHour: 1, colony: { characterName: "Ann" } };
    const planets = [{ planetId: 7, ...TAX }];
    expect(withColonyReadings({ planets, resources: [typed(7, 2268), typed(7, 2309), typed(8, 2268)] }, [measured]))
      .toEqual({ planets, resources: [typed(7, 2309), typed(8, 2268), measured] });
  });
});

describe("indexObservations", () => {
  it("keys taxes by planet and 3-day rates by planet and resource", () => {
    const index = indexObservations({
      planets: [{ planetId: 7, customsTax: 0.05, npcOffice: false }],
      resources: [{ planetId: 7, typeId: 2268, unitsPerHour: 9_000, heads: 4, programHours: 72 }],
    });
    expect([...index.tax]).toEqual([[7, 0.05]]);
    expect([...index.rate]).toEqual([["7:2268", 2_250]]);
  });
});
