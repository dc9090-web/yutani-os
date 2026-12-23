import { describe, expect, it } from "vitest";
import { piCellPrice, piMoney, piMoneySum, piPercent, piSignedPercent, piUnits } from "../../src/lib/pi/format.js";

describe("piCellPrice", () => {
  it.each([
    [null, "—"], [0, "—"], [-5, "—"],
    [0.001, "0.01 ISK"], [0.04, "0.04 ISK"], [3.37, "3.37 ISK"], [6, "6.00 ISK"], [99.99, "99.99 ISK"],
    [99.996, "100 ISK"], [100, "100 ISK"], [437.4, "437 ISK"],
    [999.6, "1k ISK"], [1000, "1k ISK"], [11_700, "11.7k ISK"], [85_900, "85.9k ISK"], [12_000, "12k ISK"], [999_940, "999.9k ISK"],
    [999_960, "1M ISK"], [1_200_000, "1.2M ISK"], [2_040_000, "2.04M ISK"],
    [999_996_000, "1B ISK"], [2_450_000_000, "2.45B ISK"],
  ])("shows %s as %s", (value, text) => { expect(piCellPrice(value)).toBe(text); });
});

describe("piUnits", () => {
  it.each([
    [0, "0"], [512, "512"], [1_000, "1k"], [1_540, "1.5k"], [1_999, "2k"], [9_960, "10k"], [850_400, "850k"],
    [999_700, "1M"], [1_200_000, "1.2M"], [999_960_000, "1B"], [3_400_000_000, "3.4B"],
  ])("shows %s as %s", (value, text) => { expect(piUnits(value)).toBe(text); });
});

describe("piMoney", () => {
  it.each([
    [0, "0"], [437.4, "437"], [999.6, "1k"], [860_000, "860k"], [864_260, "864.3k"], [999_960, "1M"],
    [4_933_500, "4.93M"], [29_040_000, "29.04M"], [2_450_000_000, "2.45B"],
    [-1_200_000, "−1.2M"], [-860_000, "−860k"], [-0.2, "0"],
  ])("shows %s as %s", (value, text) => { expect(piMoney(value)).toBe(text); });
});

describe("piMoneySum", () => {
  it("shows every part in the unit of the largest", () => {
    expect(piMoneySum(29_040_000, [19_008_000, 1_267_200, 2_851_200, 980_100]))
      .toEqual({ start: "29.04M", deductions: ["19.01M", "1.27M", "2.85M", "0.98M"], total: "4.93M" });
  });

  it("adds up exactly where rounding each part alone would not", () => {
    // Alone these read 10M − 1M − 1M − 1M = 6.99M.
    expect(piMoneySum(10_000_000, [1_004_000, 1_004_000, 1_004_000]))
      .toEqual({ start: "10M", deductions: ["1M", "1.01M", "1M"], total: "6.99M" });
  });

  it("shows a loss, and nothing as 0", () => {
    expect(piMoneySum(1_000_000, [2_200_000, 0])).toEqual({ start: "1M", deductions: ["2.2M", "0"], total: "−1.2M" });
  });
});

describe("piPercent", () => {
  it.each([[0.1, "10%"], [0.03375, "3.375%"], [0.07, "7%"], [0, "0%"]])("shows %s as %s", (value, text) => {
    expect(piPercent(value)).toBe(text);
  });
});

describe("piSignedPercent", () => {
  it.each([[0.17, "17.0%"], [-0.505, "−50.5%"], [-0.0001, "0.0%"], [0, "0.0%"]])("shows %s as %s", (value, text) => {
    expect(piSignedPercent(value)).toBe(text);
  });
});
