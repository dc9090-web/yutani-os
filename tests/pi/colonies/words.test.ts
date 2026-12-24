import { describe, expect, it } from "vitest";
import {
  attentionText, COLONIES_EMPTY, COLONIES_NOTES, estimateNote, exportLines, extractorFacts, factoryLines, goods, importFacts,
  PARTIAL_NOTE, scopeNoticeText, slotsText, spanText, stockLines, unpricedText,
} from "../../../src/lib/pi/colonies/words.js";
import type { ColonyFlow } from "../../../src/lib/pi/colonies/flow.js";
import type { Attention } from "../../../src/lib/pi/colonies/status.js";
import { indexProducts } from "../../../src/lib/pi/planner/fit.js";
import { PA, PB, PRODUCTS, RA, XAB } from "../planner/fixtures.js";
import { colony, emptyExtractor, extractor } from "./fixtures.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-12-24T12:00:00Z");
const at = (reason: Attention["reason"], offset: number): Attention => ({ state: offset <= 0 ? "expired" : "ok", reason, atMs: NOW + offset });

describe("spanText", () => {
  it.each([
    [12 * MINUTE, "12 m"],
    [3 * HOUR, "3 h"],
    [3 * HOUR + 59 * MINUTE, "3 h"],
    [DAY, "1 d"],
    [DAY + 4 * HOUR, "1 d 4 h"],
    [-5 * HOUR, "0 m"],
  ])("%i ms reads %s", (ms, text) => expect(spanText(ms)).toBe(text));
});

describe("attentionText", () => {
  it.each([
    ["extractor", -3 * HOUR, "Extractor ended 3 h ago"],
    ["extractor", 0, "Extractor ended 0 m ago"],
    ["extractor", 28 * HOUR, "Extractor ends in 1 d 4 h"],
    ["inputs", -2 * HOUR, "Inputs ran out 2 h ago"],
    ["inputs", 6 * HOUR, "Inputs run out in 6 h"],
    ["noProgram", 0, "Extractor has no program"],
  ] as const)("%s at %i ms reads %s", (reason, offset, text) => expect(attentionText(at(reason, offset), NOW)).toBe(text));

  it("tells an idle colony from one whose recipe is not known", () => {
    const idle: Attention = { state: "idle", reason: "idle", atMs: null };
    expect(attentionText(idle, NOW)).toBe("Nothing running");
    expect(attentionText(idle, NOW, true)).toBe("Recipe not known");
    expect(attentionText(at("extractor", 6 * HOUR), NOW, true)).toBe("Extractor ends in 6 h");
  });
});

const index = indexProducts(PRODUCTS);
const flow: ColonyFlow = {
  exports: [{ typeId: XAB, perDay: 240 }, { typeId: PB, perDay: 10 }],
  imports: [{ typeId: PA, perDay: 1920, stock: 960, runsOutMs: NOW }],
  factories: [{ outputTypeId: XAB, count: 2, share: 0.5 }],
  unknownFactories: 1,
};

describe("the Colonies tab's lines", () => {
  it("keeps its standing sentences", () => {
    expect(COLONIES_EMPTY).toBe("No colonies yet. When a character sets one up in game, it appears here within about half an hour.");
    expect(COLONIES_NOTES).toEqual([
      "ISK a day is before customs tax and fees.",
      'EVE only updates a colony when you open that planet in game, so stock is as of "Seen in game". Extractor timers stay exact.',
    ]);
    expect(PARTIAL_NOTE).toBe("* leaves out goods with no price");
  });

  it("names goods once each, with a dash for none", () => {
    expect(goods([RA, PA, RA], index)).toBe("Raw A, Processed A");
    expect(goods([], index)).toBe("—");
  });

  it("words the estimate's note and a character's slots", () => {
    expect(estimateNote(false)).toBe("before customs tax and fees");
    expect(estimateNote(true)).toBe("before customs tax and fees · some goods have no price");
    expect(slotsText(2, 5)).toBe("2 of 5 colonies");
  });

  it("tells an extractor's facts without a clock", () => {
    expect(extractorFacts(extractor(RA), index)).toBe("Raw A · 5 heads · 2.4k an hour · 171k in all");
    expect(extractorFacts(emptyExtractor, index)).toBe("No program");
  });

  it("lists factories, the unknown last", () => {
    expect(factoryLines(flow, index)).toEqual(["2 × Refined AB · 50% of full rate", "1 with an unknown recipe"]);
    expect(factoryLines({ ...flow, factories: [], unknownFactories: 0 }, index)).toEqual([]);
  });

  it("words imports, exports and stock", () => {
    expect(importFacts(flow.imports[0]!, index)).toBe("Processed A · 1.9k a day · 960 in stock");
    expect(exportLines(flow, new Map([[XAB, { buy: 11_000, sell: null }]]), index)).toEqual([
      "Refined AB · 240 a day · 2.64M ISK at Jita buy",
      "Processed B · 10 a day · — at Jita buy",
    ]);
    expect(stockLines(colony({ stock: [{ typeId: PA, amount: 960 }] }), index)).toEqual(["Processed A · 960"]);
  });

  it("names the goods with no price, if any", () => {
    expect(unpricedText([RA, PB], index)).toBe("No price for Raw A, Processed B");
    expect(unpricedText([], index)).toBeNull();
  });

  it("asks the characters without the scope to log in again", () => {
    expect(scopeNoticeText(["Cy"])).toBe("1 character needs to log in again so PI can read their colonies: Cy.");
    expect(scopeNoticeText(["Cy", "Di"])).toBe("2 characters need to log in again so PI can read their colonies: Cy, Di.");
    expect(scopeNoticeText([])).toBeNull();
  });
});
