import { describe, expect, it } from "vitest";
import { programOf, programRate } from "../../../src/lib/pi/colonies/program.js";
import { colonyReadings } from "../../../src/lib/pi/colonies/readings.js";
import { rateAtReference } from "../../../src/lib/pi/planner/observations.js";
import { colony, emptyExtractor, extractor, HOUR, iso, T0 } from "./fixtures.js";

const RATE = 2374.625;

describe("colonyReadings", () => {
  it("reads one extractor, expired or not", () => {
    const [reading] = colonyReadings([colony({ extractors: [extractor(1)] })]);
    expect(reading).toEqual({
      planetId: 100, typeId: 1, unitsPerHour: RATE, heads: 5, programHours: 72, colony: { characterName: "Ann" },
    });
    expect(rateAtReference(reading!)).toBeGreaterThan(0);
  });

  it("sums one character's extractors on a resource and takes the longest program", () => {
    const long = extractor(1, T0, { heads: 8, expiryAt: iso(T0 + 96 * HOUR) });
    const [reading, ...rest] = colonyReadings([colony({ extractors: [extractor(1), long] })]);
    expect(rest).toEqual([]);
    expect(reading).toMatchObject({ heads: 13, programHours: 96 });
    expect(reading!.unitsPerHour).toBeCloseTo(RATE + programRate(programOf(long)!), 8);
  });

  it("takes the later install when two characters have the planet", () => {
    const ann = colony({ extractors: [extractor(1, T0 + HOUR, { heads: 3 })] });
    const bob = colony({ characterId: 2, characterName: "Bob", extractors: [extractor(1)] });
    for (const order of [[ann, bob], [bob, ann]]) {
      expect(colonyReadings(order)).toEqual([expect.objectContaining({ heads: 3, colony: { characterName: "Ann" } })]);
    }
  });

  it("gives nothing without heads, a program or a full cycle", () => {
    const extractors = [
      extractor(1, T0, { heads: 0 }),
      emptyExtractor,
      extractor(2, T0, { expiryAt: iso(T0 + HOUR) }),
    ];
    expect(colonyReadings([colony({ extractors })])).toEqual([]);
  });

  it("clamps a program's hours to what a typed reading may hold", () => {
    const [reading] = colonyReadings([colony({ extractors: [extractor(1, T0, { expiryAt: iso(T0 + 400 * HOUR) })] })]);
    expect(reading!.programHours).toBe(336);
    expect(rateAtReference(reading!)).not.toBeNaN();
  });

  it("sorts by planet, then resource", () => {
    const readings = colonyReadings([
      colony({ planetId: 200, extractors: [extractor(1)] }),
      colony({ extractors: [extractor(2), extractor(1)] }),
    ]);
    expect(readings.map((r) => [r.planetId, r.typeId])).toEqual([[100, 1], [100, 2], [200, 1]]);
  });
});
