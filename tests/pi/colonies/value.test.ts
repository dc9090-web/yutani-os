import { describe, expect, it } from "vitest";
import type { ColonyFlow } from "../../../src/lib/pi/colonies/flow.js";
import { colonyValue } from "../../../src/lib/pi/colonies/value.js";

const flow: ColonyFlow = {
  exports: [{ typeId: 20, perDay: 100 }, { typeId: 1, perDay: 10 }],
  imports: [{ typeId: 11, perDay: 50, stock: 0, runsOutMs: 0 }],
  factories: [],
  unknownFactories: 0,
};
const price = (buy: number | null, sell: number | null) => ({ buy, sell });

describe("colonyValue", () => {
  it("sells exports at the buy price and buys imports at the sell price", () => {
    const prices = new Map([[20, price(30, 40)], [1, price(2, 3)], [11, price(5, 7)]]);
    expect(colonyValue(flow, prices)).toEqual({ exportsIsk: 3020, importsIsk: 350, perDay: 2670, unpriced: [] });
  });

  it("counts nothing for an export nobody buys and names it", () => {
    const prices = new Map([[20, price(30, 40)], [1, price(null, 3)], [11, price(5, 7)]]);
    expect(colonyValue(flow, prices)).toEqual({ exportsIsk: 3000, importsIsk: 350, perDay: 2650, unpriced: [1] });
  });

  it("does not know the value when no export has a price, rather than counting the imports as a loss", () => {
    const prices = new Map([[20, price(null, 40)], [11, price(5, 7)]]);
    expect(colonyValue(flow, prices)).toEqual({ exportsIsk: 0, importsIsk: 350, perDay: null, unpriced: [1, 20] });
  });

  it("has no value for a colony that exports nothing", () => {
    expect(colonyValue({ ...flow, exports: [], imports: [] }, new Map())).toEqual({ exportsIsk: 0, importsIsk: 0, perDay: null, unpriced: [] });
  });

  it("counts nothing for an import nobody sells and names it", () => {
    const prices = new Map([[20, price(30, 40)], [1, price(2, 3)], [11, price(5, null)]]);
    expect(colonyValue(flow, prices)).toEqual({ exportsIsk: 3020, importsIsk: 0, perDay: 3020, unpriced: [11] });
  });
});
