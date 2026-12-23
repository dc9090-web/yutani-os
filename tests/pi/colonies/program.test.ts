import { describe, expect, it } from "vitest";
import {
  cycleOutputs, extractedBy, isRunning, programOf, programRate, programTotal,
} from "../../../src/lib/pi/colonies/program.js";
import { extractor, HOUR, iso, T0 } from "./fixtures.js";

const program = () => programOf(extractor(1))!;

describe("cycle outputs", () => {
  it("matches the first reference program", () => {
    const out = cycleOutputs(6965, 1800, 171_000);
    expect(out).toHaveLength(95);
    expect(out.slice(0, 4)).toEqual([24261, 20481, 16053, 13903]);
    expect(out.slice(-2)).toEqual([5113, 5389]);
    expect(out.reduce((a, b) => a + b, 0)).toBe(789314);
  });

  it("matches the second reference program", () => {
    const out = cycleOutputs(1200, 7200, 259_200);
    expect(out).toHaveLength(36);
    expect(out.slice(0, 3)).toEqual([9160, 12717, 10090]);
    expect(programTotal(program())).toBe(170973);
    expect(programRate(program())).toBe(2374.625);
  });

  it("has nothing for a program shorter than one cycle", () => {
    expect(cycleOutputs(1200, 7200, 7000)).toEqual([]);
    const short = programOf(extractor(1, T0, { expiryAt: iso(T0 + 7_000_000) }))!;
    expect(programTotal(short)).toBe(0);
    expect(programRate(short)).toBe(0);
  });
});

describe("programOf", () => {
  it("reads a full extractor", () => {
    expect(program()).toEqual({
      productTypeId: 1, heads: 5, qtyPerCycle: 1200, cycleSeconds: 7200, installMs: T0, expiryMs: T0 + 72 * HOUR,
    });
  });

  it.each(["productTypeId", "qtyPerCycle", "cycleSeconds", "installAt", "expiryAt"] as const)("is null without %s", (key) => {
    expect(programOf(extractor(1, T0, { [key]: null }))).toBeNull();
  });

  it("is null when it ends before it starts, or has no cycle length", () => {
    expect(programOf(extractor(1, T0, { expiryAt: iso(T0 - HOUR) }))).toBeNull();
    expect(programOf(extractor(1, T0, { expiryAt: iso(T0) }))).toBeNull();
    expect(programOf(extractor(1, T0, { cycleSeconds: 0 }))).toBeNull();
  });
});

describe("over time", () => {
  it("pays out each cycle as it ends", () => {
    expect(extractedBy(program(), T0 - 5 * HOUR)).toBe(0);
    expect(extractedBy(program(), T0 + HOUR)).toBe(0);
    expect(extractedBy(program(), T0 + 2 * HOUR + 1)).toBe(9160);
    expect(extractedBy(program(), T0 + 72 * HOUR)).toBe(170973);
    expect(extractedBy(program(), T0 + 500 * HOUR)).toBe(170973);
  });

  it("is running from install until just before expiry", () => {
    expect(isRunning(program(), T0 - 1)).toBe(false);
    expect(isRunning(program(), T0)).toBe(true);
    expect(isRunning(program(), T0 + 72 * HOUR)).toBe(false);
  });
});
