import { describe, expect, it } from "vitest";
import { attentionText, spanText } from "../../../src/app/pi/colony-words.js";
import type { Attention } from "../../../src/lib/pi/colonies/status.js";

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
