import { describe, expect, it } from "vitest";
import { phasesOf, phaseStarts } from "../../../src/lib/pi/colonies/phases.js";
import { colony, emptyExtractor, extractor, HOUR, iso, T0 } from "./fixtures.js";

describe("the phases of colonies", () => {
  it("splits time at every program start and end", () => {
    const a = colony({ extractors: [extractor(1), emptyExtractor] });
    const b = colony({ planetId: 101, extractors: [extractor(2, T0 + HOUR)] });
    expect(phaseStarts([a, b])).toEqual([0, T0, T0 + HOUR, T0 + 72 * HOUR, T0 + 73 * HOUR]);
    expect(phaseStarts([colony()])).toEqual([0]);
  });

  it("names a moment two programs share once", () => {
    expect(phaseStarts([colony({ extractors: [extractor(1), extractor(2)] })])).toEqual([0, T0, T0 + 72 * HOUR]);
  });

  it("merges neighbours that read the same", () => {
    expect(phasesOf([0, 10, 20], (at) => ({ isk: at < 20 ? "a" : "b" }))).toEqual([{ from: null, isk: "a" }, { from: iso(20), isk: "b" }]);
  });
});
