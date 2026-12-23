import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, parseSettings } from "../../../src/lib/pi/planner/settings.js";

describe("parseSettings", () => {
  it("returns the defaults when there is nothing usable", () => {
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("nonsense")).toEqual(DEFAULT_SETTINGS);
  });

  it("replaces each invalid field with its default", () => {
    expect(
      parseSettings({
        resetDays: 0,
        selling: "x",
        lowsecTax: -1,
        highsecOwnerTax: 2,
        lowsecRate: "fast",
        maxJumps: 99,
        shareCap: 0,
        sellerId: "a",
        inputs: 3,
        characterIds: [1, "b"],
        factoryPlanetTypeId: "Barren",
      }),
    ).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps the valid fields and defaults the rest", () => {
    const stored = { resetDays: 2, selling: "orders", lowsecRate: 2400, characterIds: [5, 6] };
    expect(parseSettings(stored)).toEqual({ ...DEFAULT_SETTINGS, ...stored });
  });

  it("keeps every field at a non-default value", () => {
    const stored = {
      resetDays: 14,
      selling: "orders",
      sellerId: 42,
      inputs: "own",
      lowsecRate: 100_000,
      lowsecTax: 0,
      highsecOwnerTax: 1,
      maxJumps: 12,
      shareCap: 0.001,
      characterIds: [7],
      systemIds: [30_002_813, 30_002_809],
      factoryPlanetTypeId: 13,
    };
    expect(parseSettings(stored)).toEqual(stored);
  });

  it("allows fractional days but not fractional jumps", () => {
    expect(parseSettings({ resetDays: 2.5 }).resetDays).toBe(2.5);
    expect(parseSettings({ maxJumps: 2.5 }).maxJumps).toBe(DEFAULT_SETTINGS.maxJumps);
  });

  it("reads the chosen systems in order, without what is not an id, at most 10", () => {
    const systems = (systemIds: unknown) => parseSettings({ systemIds }).systemIds;
    expect(parseSettings({}).systemIds).toEqual([]);
    expect(systems([9, "x", 4, -1, 2.5, null, 7])).toEqual([9, 4, 7]);
    expect(systems([9, 4, 9])).toEqual([9, 4]);
    expect(systems([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1])).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
    expect(systems("9")).toEqual([]);
    expect(systems({ 0: 9 })).toEqual([]);
  });

  it("writes factory templates for Barren planets unless another type is chosen", () => {
    const type = (factoryPlanetTypeId: unknown) => parseSettings({ factoryPlanetTypeId }).factoryPlanetTypeId;
    expect(DEFAULT_SETTINGS.factoryPlanetTypeId).toBe(2016);
    expect(type(11)).toBe(11);
    for (const bad of [0, -1, 2.5, "11", null, undefined]) expect(type(bad)).toBe(2016);
  });

  it("rejects numbers that are not finite", () => {
    expect(parseSettings({ resetDays: NaN, lowsecRate: Infinity })).toEqual(DEFAULT_SETTINGS);
  });
});
