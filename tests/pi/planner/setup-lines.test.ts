import { describe, expect, it } from "vitest";
import { lineText } from "../../../src/lib/pi/line.js";
import { indexProducts } from "../../../src/lib/pi/planner/fit.js";
import { DEFAULT_SETTINGS } from "../../../src/lib/pi/planner/settings.js";
import { chainLines, setupLines, setupTitle } from "../../../src/lib/pi/planner/setup-lines.js";
import { buildTables } from "../../../src/lib/pi/planner/view.js";
import type { PiPrice } from "../../../src/lib/pi/types.js";
import { marketData, PA, PB, PC, plannerCharacter, PRODUCTS, SP2, withPrices, XAB, XAC } from "./fixtures.js";

/** The market of tests/components/pi-planner.test.tsx. */
const PRICES: Record<number, Partial<PiPrice>> = {
  [PA]: { sellPercentile: 450, buyPercentile: 400 },
  [PB]: { sellPercentile: 450, buyPercentile: 400 },
  [PC]: { sellPercentile: 450, buyPercentile: 400 },
  [XAB]: { sellPercentile: 11_700, buyPercentile: 11_000 },
  [XAC]: { sellPercentile: 11_000, buyPercentile: 10_000 },
  [SP2]: { sellPercentile: 62_000, buyPercentile: 60_000 },
};
const market = marketData(withPrices(PRODUCTS, PRICES));
const index = indexProducts(market.products);
const alice = plannerCharacter(1, "Alice", { planets: 6 });
const tables = buildTables(market, [alice], alice, DEFAULT_SETTINGS);
const best = tables.setups[0]!;

describe("a setup's lines", () => {
  it("names the setup", () => {
    expect(setupTitle(best.spec, index, market.planetTypes)).toBe("Factory: Refined AB (processed → refined)");
  });

  it("tells its buildings, goods and money in the panel's order", () => {
    expect(setupLines(best, index, "instant").map(lineText)).toEqual([
      "22 Advanced Industry Facilities, 1 launchpad, 2 storage · setup 13.29M ISK",
      "In per day: 21,120 Processed A at 450.00 ISK, 21,120 Processed B at 450.00 ISK",
      "Out per day: 2,640 Refined AB at 11,000.00 ISK",
      "Revenue 29.04M − inputs 19.01M − import tax 1.27M − export tax 2.85M − fees 0.98M = 4.93M per day",
      "Hauling per reset: 24,077\u00a0m³\u00a0in\u00a0· 5,940\u00a0m³\u00a0out",
      "Working capital: 57.02M ISK for one reset's inputs",
    ]);
  });

  it("gives a chain's stages apart from its money", () => {
    const chain = tables.chains.find((c) => c.productId === XAB)!;
    const { stages, lines } = chainLines(chain, index, market.planetTypes, "instant");
    expect(stages).toHaveLength(chain.stages.length);
    expect(stages.map(lineText).join("\n")).toMatch(/^[<\d.]+ planets .* per day$/m);
    expect(lines.map(lineText)).toEqual([
      expect.stringMatching(/^Out per day: [\d,.]+ Refined AB at 11,000\.00 ISK$/),
      expect.stringMatching(/^Revenue .* per day$/),
      expect.stringMatching(/ over [\d.]+ planets = .* per planet per day$/),
    ]);
  });
});
