import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../../../src/lib/pi/planner/settings.js";
import { assumptionText, buildTables, ownerOf, selectedCharacters, sellerOf } from "../../../src/lib/pi/planner/view.js";
import type { PlannerCharacter } from "../../../src/lib/pi/types.js";
import { marketData, PA, PB, PC, PRODUCTS, SP2, withPrices, XAB, XAC } from "./fixtures.js";

const character = (id: number, name: string, over: Partial<PlannerCharacter> = {}): PlannerCharacter => ({
  id, name, ccLevel: 5, planets: 5, customsCodeExpertise: 0, accounting: 0, brokerRelations: 0, ...over,
});

const PRICES = {
  [PA]: { sellPercentile: 450, buyPercentile: 400 },
  [PB]: { sellPercentile: 450, buyPercentile: 400 },
  [PC]: { sellPercentile: 450, buyPercentile: 400 },
  [XAB]: { sellPercentile: 11_700, buyPercentile: 11_000 },
  [XAC]: { sellPercentile: 11_000, buyPercentile: 10_000 },
  [SP2]: { sellPercentile: 62_000, buyPercentile: 60_000 },
};
const market = marketData(withPrices(PRODUCTS, PRICES));
const settings = DEFAULT_SETTINGS;

describe("selectedCharacters", () => {
  const all = [character(1, "Five"), character(2, "Four", { ccLevel: 4 }), character(3, "Three", { ccLevel: 3 })];

  it("takes those with Command Center Upgrades 4 or better by default", () => {
    expect(selectedCharacters(all, settings).map((c) => c.id)).toEqual([1, 2]);
  });
  it("takes exactly the chosen ones, ignoring unknown ids", () => {
    expect(selectedCharacters(all, { ...settings, characterIds: [3, 999] }).map((c) => c.id)).toEqual([3]);
    expect(selectedCharacters(all, { ...settings, characterIds: [] })).toEqual([]);
  });
});

describe("sellerOf", () => {
  // Combined: Tax 6.375%, Broker 9.0%, None 10.5%.
  const none = character(1, "None"), tax = character(2, "Tax", { accounting: 5 }), broker = character(3, "Broker", { brokerRelations: 5 });

  it("picks the lowest sales tax plus broker fee, ties by name", () => {
    expect(sellerOf([none, broker, tax], settings)?.name).toBe("Tax");
    expect(sellerOf([character(4, "Zed"), character(5, "Amy")], settings)?.name).toBe("Amy");
  });
  it("respects a chosen seller, but only while selected", () => {
    expect(sellerOf([none, tax], { ...settings, sellerId: 1 })?.name).toBe("None");
    expect(sellerOf([none, tax], { ...settings, sellerId: 3 })?.name).toBe("Tax");
  });
  it("is null for nobody", () => { expect(sellerOf([], settings)).toBeNull(); });
});

describe("buildTables", () => {
  const skilled = { accounting: 5, brokerRelations: 5 };
  const best = character(1, "Best", { ...skilled, customsCodeExpertise: 5 });

  it("ranks every setup by profit, and the chains by profit per planet", () => {
    const t = buildTables(market, [best], best, settings);
    expect(t.setups).toHaveLength(8);
    expect(t.skippedForPrice).toBe(0);
    expect(t.setups[0]!.spec.id).toBe(`f:${XAB}:1`);
    expect(t.setups[0]!.profit).toBeCloseTo(4_933_500, 6);
    const profits = t.setups.map((s) => s.profit);
    expect(profits).toEqual([...profits].sort((a, b) => b - a));
    expect(t.chains.map((c) => c.productId).sort()).toEqual([XAB, XAC, SP2]);
  });

  it("leaves out and counts the setups whose price is missing", () => {
    // PC goes into nothing but itself, XAC and the two-stage SP2.
    const noPc = marketData(withPrices(PRODUCTS, { ...PRICES, [PC]: {} }));
    const t = buildTables(noPc, [best], best, settings);
    expect(t.skippedForPrice).toBe(3);
    expect(t.setups).toHaveLength(5);
  });

  it("counts the chains whose own price is missing", () => {
    const noSp2 = marketData(withPrices(PRODUCTS, { ...PRICES, [SP2]: {} }));
    const t = buildTables(noSp2, [best], best, settings);
    expect(t.chainsSkippedForPrice).toBe(1);
    expect(t.chains).toHaveLength(2);
  });

  it("does not blame a price for a setup that does not fit the command centre", () => {
    const novice = character(9, "Novice", { ccLevel: 0 });
    const t = buildTables(market, [novice], novice, settings);
    expect(t.setups).toEqual([]);
    expect(t.skippedForPrice).toBe(0);
  });

  it("uses the owner with the highest command centre level, then Customs Code Expertise", () => {
    const four = character(2, "Four", { ccLevel: 4, customsCodeExpertise: 5 });
    const fiveLow = character(3, "Five low", { customsCodeExpertise: 1 });
    const fiveHigh = character(4, "Five high", { customsCodeExpertise: 3 });
    expect(ownerOf([four, fiveLow, fiveHigh])).toBe(fiveHigh);
    const t = buildTables(market, [four, fiveLow, fiveHigh], four, settings);
    expect(t.owner).toMatchObject({ ccLevel: 5, customsCodeExpertise: 3 });
    expect(t.setups).toEqual(buildTables(market, [fiveHigh], four, settings).setups);
  });

  it("is empty when nobody is selected", () => {
    expect(buildTables(market, [], null, settings)).toEqual({ setups: [], skippedForPrice: 0, chains: [], chainsSkippedForPrice: 0, owner: null });
  });
});

describe("assumptionText", () => {
  const owner = character(1, "Best", { customsCodeExpertise: 4 });

  it("names the low-sec tax and the rate", () => {
    expect(assumptionText(["rate", "lowsecTax"], settings, owner))
      .toBe("Assumes 10% low-sec customs tax and 1,500 per head per hour (3-day program).");
  });
  it("is empty for no assumptions", () => { expect(assumptionText([], settings, owner)).toBe(""); });
  it("gives the rate at the reset's program length, and what it was scaled from", () => {
    // 1,500 × 0.4074
    expect(assumptionText(["rate"], { ...settings, resetDays: 14 }, owner)).toBe("Assumes 611 per head per hour (14-day program, scaled from 1,500 at 3 days).");
  });
  it("splits the high-sec tax into its two parts", () => {
    expect(assumptionText(["highsecTax"], settings, owner)).toBe("Assumes 16% high-sec customs tax (10% owner + 6% NPC for Best).");
  });
  it("lists all three", () => {
    expect(assumptionText(["rate", "lowsecTax", "highsecTax"], settings, owner)).toBe(
      "Assumes 10% low-sec customs tax, 1,500 per head per hour (3-day program) and 16% high-sec customs tax (10% owner + 6% NPC for Best).",
    );
  });
});
