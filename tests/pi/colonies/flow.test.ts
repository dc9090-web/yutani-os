import { describe, expect, it } from "vitest";
import { colonyFlow } from "../../../src/lib/pi/colonies/flow.js";
import { colony, emptyExtractor, extractor, HOUR, INDEX, iso, T0 } from "./fixtures.js";

/** 789314 units of raw 1 over 47.5 hours: more than two factories of 10 can take, less than three. */
const rich = extractor(1, T0, { qtyPerCycle: 6965, cycleSeconds: 1800, expiryAt: iso(T0 + 171_000_000) });
const supply = (789314 / 47.5) * 24;

describe("colonyFlow", () => {
  it("exports the surplus raw and the product when the factories cannot take it all", () => {
    const flow = colonyFlow(colony({ extractors: [rich], factories: [{ outputTypeId: 10, count: 1 }] }), INDEX, T0);
    expect(flow.factories).toEqual([{ outputTypeId: 10, count: 1, share: 1 }]);
    expect(flow.exports.map((l) => l.typeId)).toEqual([1, 10]);
    expect(flow.exports[0]!.perDay).toBeCloseTo(supply - 144_000, 6);
    expect(flow.exports[1]!.perDay).toBeCloseTo(960, 6);
    expect(flow.imports).toEqual([]);
  });

  it("runs too many factories at the share the extractor feeds", () => {
    const flow = colonyFlow(colony({ extractors: [rich], factories: [{ outputTypeId: 10, count: 3 }] }), INDEX, T0);
    expect(flow.factories[0]!.share).toBeCloseTo(supply / 432_000, 10);
    expect(flow.exports.map((l) => l.typeId)).toEqual([10]);
    expect(flow.exports[0]!.perDay).toBeCloseTo((supply / 3000) * 20, 6);
  });

  it("feeds higher tiers from what is made here", () => {
    const flow = colonyFlow(
      colony({
        extractors: [rich],
        factories: [{ outputTypeId: 20, count: 2 }, { outputTypeId: 10, count: 1 }],
      }),
      INDEX,
      T0,
    );
    // 960 of A a day made here feeds 24 of the 48 runs of C; B is imported for those runs.
    expect(flow.factories).toEqual([
      { outputTypeId: 10, count: 1, share: 1 },
      { outputTypeId: 20, count: 2, share: 0.5 },
    ]);
    expect(flow.imports.map((l) => [l.typeId, l.perDay])).toEqual([[11, 960]]);
    expect(flow.exports.map((l) => l.typeId)).toEqual([1, 20]);
  });

  it("serves the lower type id first when two products of a tier share an input made here", () => {
    const flow = colonyFlow(
      colony({
        extractors: [rich],
        factories: [{ outputTypeId: 21, count: 2 }, { outputTypeId: 20, count: 1 }, { outputTypeId: 10, count: 2 }],
      }),
      INDEX,
      T0,
    );
    // 1920 of A a day is 48 runs: C takes its full 24, which leaves D 24 of its 48.
    expect(flow.factories).toEqual([
      { outputTypeId: 10, count: 2, share: 1 },
      { outputTypeId: 20, count: 1, share: 1 },
      { outputTypeId: 21, count: 2, share: 0.5 },
    ]);
    expect(flow.exports.map((l) => l.typeId)).toEqual([1, 20, 21]);
  });

  it("starves the factories of an expired extractor without importing for it", () => {
    const flow = colonyFlow(colony({ extractors: [rich], factories: [{ outputTypeId: 10, count: 2 }] }), INDEX, T0 + 100 * HOUR);
    expect(flow.factories).toEqual([{ outputTypeId: 10, count: 2, share: 0 }]);
    expect(flow.exports).toEqual([]);
    expect(flow.imports).toEqual([]);
  });

  it("imports what is not made here and dates its run-out from the stock", () => {
    const flow = colonyFlow(
      colony({ factories: [{ outputTypeId: 20, count: 1 }], stock: [{ typeId: 10, amount: 480 }] }),
      INDEX,
      T0 + 500 * HOUR,
    );
    expect(flow.factories).toEqual([{ outputTypeId: 20, count: 1, share: 1 }]);
    expect(flow.imports).toEqual([
      { typeId: 10, perDay: 960, stock: 480, runsOutMs: T0 + 12 * HOUR },
      { typeId: 11, perDay: 960, stock: 0, runsOutMs: T0 },
    ]);
    expect(flow.exports).toEqual([{ typeId: 20, perDay: 120 }]);
  });

  it("counts factories of an unknown recipe and leaves them out", () => {
    const flow = colonyFlow(
      colony({ factories: [{ outputTypeId: null, count: 2 }, { outputTypeId: 999, count: 1 }] }),
      INDEX,
      T0,
    );
    expect(flow).toEqual({ exports: [], imports: [], factories: [], unknownFactories: 3 });
  });

  it("is empty for a colony with nothing running", () => {
    expect(colonyFlow(colony({ extractors: [emptyExtractor] }), INDEX, T0)).toEqual({
      exports: [], imports: [], factories: [], unknownFactories: 0,
    });
  });
});
