import { describe, expect, it } from "vitest";
import { piCellPrice, piUnits } from "../../src/lib/pi/format.js";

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
