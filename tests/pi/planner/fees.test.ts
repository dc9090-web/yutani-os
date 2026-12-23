import { describe, expect, it } from "vitest";
import {
  brokerFee,
  exportFee,
  highsecRate,
  importFee,
  programFactor,
  salesTax,
} from "../../../src/lib/pi/planner/fees.js";

describe("market fees", () => {
  it("cuts sales tax by 11% of itself per Accounting level", () => {
    expect(salesTax(5)).toBeCloseTo(0.03375, 10);
    expect(salesTax(0)).toBeCloseTo(0.075, 10);
  });

  it("cuts the broker fee by 0.3 points per Broker Relations level", () => {
    expect(brokerFee(5)).toBeCloseTo(0.015, 10);
    expect(brokerFee(0)).toBeCloseTo(0.03, 10);
  });
});

describe("customs tax", () => {
  it("adds the owner's rate to the high-sec NPC part left after Customs Code Expertise", () => {
    expect(highsecRate(4, 0.1)).toBeCloseTo(0.16, 10);
    expect(highsecRate(5, 0.1)).toBeCloseTo(0.15, 10);
    expect(highsecRate(0, 0)).toBeCloseTo(0.1, 10);
  });

  it("charges export on the tier's tax base and import at half that", () => {
    // The wiki's worked example: a 400 ISK processed unit at 10%.
    expect(exportFee(1, 0.1)).toBe(40);
    expect(importFee(1, 0.1)).toBe(20);
    expect(exportFee(4, 0.15)).toBe(180_000);
  });
});

describe("programFactor", () => {
  it("is exactly 1 for the 3-day reference program", () => {
    expect(programFactor(3)).toBe(1);
  });

  it("lowers the average rate of longer programs and raises it for shorter ones", () => {
    expect(programFactor(14)).toBeCloseTo(0.4074, 3);
    expect(programFactor(1)).toBeCloseTo(1.5387, 3);
  });
});
