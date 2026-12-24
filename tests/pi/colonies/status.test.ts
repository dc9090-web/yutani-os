import { describe, expect, it } from "vitest";
import type { ColonyFlow } from "../../../src/lib/pi/colonies/flow.js";
import { byAttention, colonyAttention, colonyDue, SOON_MS, type Attention } from "../../../src/lib/pi/colonies/status.js";
import { colony, emptyExtractor, extractor, HOUR, T0 } from "./fixtures.js";

const flow = (...runsOutMs: number[]): ColonyFlow => ({
  exports: [], factories: [], unknownFactories: 0,
  imports: runsOutMs.map((at, i) => ({ typeId: i + 1, perDay: 1, stock: 0, runsOutMs: at })),
});
const EXPIRY = T0 + 72 * HOUR;
const running = colony({ extractors: [extractor(1)] });

describe("colonyAttention", () => {
  it("is ok until a day before the extractor ends, then soon, then expired", () => {
    expect(colonyAttention(running, flow(), T0)).toEqual({ state: "ok", reason: "extractor", atMs: EXPIRY });
    expect(colonyAttention(running, flow(), EXPIRY - SOON_MS).state).toBe("soon");
    expect(colonyAttention(running, flow(), EXPIRY).state).toBe("expired");
  });

  it("takes the earliest of extractor ends and input run-outs", () => {
    const two = colony({ extractors: [extractor(1, T0 + HOUR), extractor(2)] });
    expect(colonyAttention(two, flow(), T0).atMs).toBe(EXPIRY);
    expect(colonyAttention(two, flow(EXPIRY + HOUR, T0 + HOUR), T0)).toEqual({ state: "soon", reason: "inputs", atMs: T0 + HOUR });
  });

  it("needs the owner now for an extractor with no program", () => {
    const bare = colony({ extractors: [extractor(1), emptyExtractor] });
    expect(colonyAttention(bare, flow(), T0)).toEqual({ state: "expired", reason: "noProgram", atMs: T0 });
    expect(colonyAttention(bare, flow(), EXPIRY + HOUR)).toEqual({ state: "expired", reason: "extractor", atMs: EXPIRY });
  });

  it("names no program before an extractor end before inputs on a tie", () => {
    expect(colonyAttention(running, flow(EXPIRY), EXPIRY).reason).toBe("extractor");
    const bare = colony({ extractors: [extractor(1), emptyExtractor] });
    expect(colonyAttention(bare, flow(EXPIRY), EXPIRY).reason).toBe("noProgram");
  });

  it("is idle with nothing to wait for", () => {
    expect(colonyAttention(colony(), flow(), T0)).toEqual({ state: "idle", reason: "idle", atMs: null });
  });
});

describe("colonyDue", () => {
  it("lists all the colony waits for: no program, then extractor ends, then inputs", () => {
    const mixed = colony({ extractors: [emptyExtractor, extractor(1)] });
    expect(colonyDue(mixed, flow(T0 + HOUR)).map((d) => d.reason)).toEqual(["noProgram", "extractor", "inputs"]);
    expect(colonyDue(mixed, flow(T0 + HOUR)).map((d) => d.atMs)).toEqual([null, EXPIRY, T0 + HOUR]);
    expect(colonyDue(colony(), flow())).toEqual([]);
  });
});

describe("byAttention", () => {
  const row = (atMs: number | null, characterName: string, planetName: string) => ({
    attention: { state: atMs === null ? "idle" : "ok", reason: "idle", atMs } as Attention,
    colony: colony({ characterName, planetName }),
  });

  it("sorts soonest first, idle last, then by character and planet", () => {
    const rows = [
      row(null, "Bob", "I"), row(200, "Ann", "I"), row(null, "Ann", "I"),
      row(100, "Bob", "I"), row(100, "Ann", "II"), row(100, "Ann", "I"),
    ];
    expect(rows.sort(byAttention).map((r) => [r.attention.atMs, r.colony.characterName, r.colony.planetName])).toEqual([
      [100, "Ann", "I"], [100, "Ann", "II"], [100, "Bob", "I"], [200, "Ann", "I"], [null, "Ann", "I"], [null, "Bob", "I"],
    ]);
  });
});
