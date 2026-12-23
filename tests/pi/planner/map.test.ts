import { describe, it, expect } from "vitest";
import { routesFrom } from "../../../src/lib/pi/planner/map.js";

const A = 1, B = 2, C = 3, D = 4;
/** Everything but `low` is high-sec. */
const highsecBut = (...low: number[]) => (id: number) => !low.includes(id);

describe("routesFrom", () => {
  const line = [[A, B], [B, C], [C, D]] as const;

  it("counts jumps and the non-high-sec systems entered, leaving the origin out", () => {
    expect(routesFrom(A, line, highsecBut(C, D), 12)).toEqual(new Map([
      [B, { jumps: 1, lowsecJumps: 0 }],
      [C, { jumps: 2, lowsecJumps: 1 }],
      [D, { jumps: 3, lowsecJumps: 2 }],
    ]));
  });

  it("takes the fewest low-sec systems among equally short routes, in either edge order", () => {
    const viaLow = [[A, B], [B, D]] as const;
    const viaHigh = [[A, C], [C, D]] as const;
    for (const edges of [[...viaLow, ...viaHigh], [...viaHigh, ...viaLow]]) {
      expect(routesFrom(A, edges, highsecBut(B), 12).get(D)).toEqual({ jumps: 2, lowsecJumps: 0 });
    }
  });

  it("carries the fewest low-sec systems on past the layer where routes meet", () => {
    const E = 5;
    const edges = [[A, B], [A, C], [B, D], [C, D], [D, E]] as const;
    expect(routesFrom(A, edges, highsecBut(B, E), 12).get(E)).toEqual({ jumps: 3, lowsecJumps: 1 });
  });

  it("prefers a shorter route through low-sec to a longer high-sec one", () => {
    const edges = [[A, B], [B, D], [A, C], [C, 5], [5, D]] as const;
    expect(routesFrom(A, edges, highsecBut(B), 12).get(D)).toEqual({ jumps: 2, lowsecJumps: 1 });
  });

  it("leaves out systems beyond maxJumps", () => {
    expect([...routesFrom(A, line, highsecBut(), 2).keys()]).toEqual([B, C]);
  });

  it("connects both ways over a gate listed in one direction only", () => {
    expect(routesFrom(D, line, highsecBut(), 12).get(A)).toEqual({ jumps: 3, lowsecJumps: 0 });
  });

  it("is empty for an origin with no edges", () => {
    expect(routesFrom(99, line, highsecBut(), 12).size).toBe(0);
  });
});
