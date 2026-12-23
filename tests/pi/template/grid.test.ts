import { describe, expect, it } from "vitest";
import { angleBetween, hexAt, parentOf, positionOf } from "../../../src/lib/pi/template/grid.js";

const PLACES = Array.from({ length: 61 }, (_, n) => n);
const position = (n: number) => positionOf(hexAt(n));

describe("the spiral", () => {
  it("starts at the centre, on the equator", () => {
    expect(hexAt(0)).toEqual({ ring: 0, q: 0, r: 0 });
    expect(position(0)).toEqual({ la: Math.PI / 2, lo: Math.PI });
  });

  it("fills ring after ring", () => {
    const ringOf = (n: number) => (n === 0 ? 0 : n <= 6 ? 1 : n <= 18 ? 2 : n <= 36 ? 3 : 4);
    expect(PLACES.map((n) => hexAt(n).ring)).toEqual(PLACES.map(ringOf));
  });

  it("never takes a place twice", () => {
    const seen = new Set(PLACES.map((n) => `${hexAt(n).q},${hexAt(n).r}`));
    expect(seen.size).toBe(61);
  });
});

describe("positions", () => {
  it("keeps every two buildings at least 0.0120 rad apart", () => {
    for (const a of PLACES) {
      for (const b of PLACES.slice(a + 1)) {
        expect(angleBetween(position(a), position(b))).toBeGreaterThanOrEqual(0.012);
      }
    }
  });

  it("measures the angle over the sphere, not on the map", () => {
    expect(angleBetween({ la: Math.PI / 2, lo: 1 }, { la: Math.PI / 2, lo: 1.5 })).toBeCloseTo(0.5, 10);
    expect(angleBetween({ la: 0, lo: 1 }, { la: 0, lo: 2 })).toBeCloseTo(0, 10);
    expect(angleBetween({ la: 0, lo: 1 }, { la: Math.PI, lo: 1 })).toBeCloseTo(Math.PI, 10);
  });
});

describe("parentOf", () => {
  it("has no parent for the centre", () => {
    expect(parentOf(0)).toBeNull();
  });

  it("is a neighbour one ring closer to the centre", () => {
    for (const n of PLACES.slice(1)) {
      const parent = parentOf(n)!;
      expect(hexAt(parent).ring).toBe(hexAt(n).ring - 1);
      expect(angleBetween(position(n), position(parent))).toBeLessThanOrEqual(0.0126);
    }
  });

  it("takes the first such neighbour of the spiral", () => {
    for (const n of PLACES.slice(1)) {
      const closer = PLACES.filter((m) =>
        hexAt(m).ring === hexAt(n).ring - 1 && angleBetween(position(n), position(m)) <= 0.0126);
      expect(parentOf(n)).toBe(closer[0]);
    }
  });
});
