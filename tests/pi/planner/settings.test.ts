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
    };
    expect(parseSettings(stored)).toEqual(stored);
  });

  it("allows fractional days but not fractional jumps", () => {
    expect(parseSettings({ resetDays: 2.5 }).resetDays).toBe(2.5);
    expect(parseSettings({ maxJumps: 2.5 }).maxJumps).toBe(DEFAULT_SETTINGS.maxJumps);
  });

  it("rejects numbers that are not finite", () => {
    expect(parseSettings({ resetDays: NaN, lowsecRate: Infinity })).toEqual(DEFAULT_SETTINGS);
  });
});
