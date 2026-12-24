import { describe, expect, it } from "vitest";
import { lineText } from "../../src/lib/pi/line.js";
import { iskOrDash, onMarketText, perCycleText, PI_LOADING, spreadText } from "../../src/lib/pi/market-words.js";
import type { PiPrice } from "../../src/lib/pi/types.js";

const price: PiPrice = {
  sell: 100, buy: 90, sellPercentile: null, buyPercentile: null,
  sellVolume: null, buyVolume: null, sellOrders: null, buyOrders: null, jitaAt: "2026-12-23T10:00:00.000Z",
};

describe("the Market tab's words", () => {
  it("says the game data is still loading", () => {
    expect(PI_LOADING).toBe("PI game data is still loading. It arrives a few minutes after an update; reload shortly.");
  });

  it("shows a dash for a missing price or spread", () => {
    expect(iskOrDash(null)).toBe("—");
    expect(iskOrDash(undefined)).toBe("—");
    expect(iskOrDash(450)).toBe("450.00 ISK");
    expect(spreadText(null)).toBe("—");
    expect(spreadText({ ...price, buy: null })).toBe("—");
    expect(spreadText({ ...price, sell: 450, buy: 400 })).toBe("11.1%");
  });

  it("words what is on the market", () => {
    expect(onMarketText({ ...price, sellVolume: 1_200_000, sellOrders: 48, buyVolume: 850_000, buyOrders: 1 }))
      .toBe("1.2M units for sale (48 orders) · 850k units wanted (1 order)");
    expect(onMarketText(price)).toBe("— units for sale (— orders) · — units wanted (— orders)");
    expect(onMarketText(null)).toBe("—");
  });

  it("words what a factory makes a cycle", () => {
    expect(perCycleText({ cycleSeconds: 1800, outputQuantity: 20, inputs: [] })).toBe("20 per 30 min");
    expect(perCycleText({ cycleSeconds: 3600, outputQuantity: 5, inputs: [] })).toBe("5 per hour");
  });

  it("reads a line as plain text", () => {
    expect(lineText(["setup ", { mono: "13.29M ISK" }, "."])).toBe("setup 13.29M ISK.");
  });
});
