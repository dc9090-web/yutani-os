import { describe, expect, it } from "vitest";
import { colonyFlow } from "../../../src/lib/pi/colonies/flow.js";
import { colonyAttention } from "../../../src/lib/pi/colonies/status.js";
import { indexesOf } from "../../../src/lib/pi/colonies/total.js";
import type { Colony, ColonyCharacter } from "../../../src/lib/pi/colonies/types.js";
import { colonyValue } from "../../../src/lib/pi/colonies/value.js";
import { COLONIES_EMPTY, COLONIES_NOTES, goods, PARTIAL_NOTE } from "../../../src/lib/pi/colonies/words.js";
import { piMoney } from "../../../src/lib/pi/format.js";
import { indexProducts } from "../../../src/lib/pi/planner/fit.js";
import { coloniesView, type PiColonyView } from "../../../src/lib/pi/views/colonies.js";
import { colony, emptyExtractor, extractor, HOUR, iso, T0 } from "../colonies/fixtures.js";
import { marketData, PA, PB, PRODUCTS, RA, RB, withPrices, XAB } from "../planner/fixtures.js";

const ann: ColonyCharacter = { id: 1, name: "Ann", planets: 5, hasScope: true, checkedAt: null };
const bo: ColonyCharacter = { id: 2, name: "Bo", planets: 2, hasScope: false, checkedAt: iso(T0) };
const PRICED = marketData(withPrices(PRODUCTS, {
  [RA]: { sell: 6, buy: 5 }, [PA]: { sell: 500, buy: 400 }, [PB]: { sell: 600, buy: 500 }, [XAB]: { sell: 9000, buy: 8000 },
}));
const view = (colonies: Colony[], market = PRICED) => coloniesView({ characters: [ann], colonies }, market);

describe("the colonies view", () => {
  it("has what an extraction colony makes before, during and after its program", () => {
    const market = marketData(withPrices(PRODUCTS, { [RA]: { sell: 6, buy: 5 } }));
    const data = { characters: [ann], colonies: [colony({ extractors: [extractor(RA)] })] };
    const [only] = coloniesView(data, market).colonies;
    expect(only!.phases.map(({ from, making, isk }) => ({ from, making, isk }))).toEqual([
      { from: null, making: "—", isk: "—" },
      { from: iso(T0), making: "Raw A", isk: "285k" },
      { from: iso(T0 + 72 * HOUR), making: "—", isk: "—" },
    ]);
    expect(only!.phases[1]!.due).toEqual([{ reason: "extractor", at: iso(T0 + 72 * HOUR) }]);
    expect(only!.extractors).toEqual([{ text: "Raw A · 5 heads · 2.4k an hour · 171k in all", endsAt: iso(T0 + 72 * HOUR) }]);
  });

  it("words a colony and its factories", () => {
    const [only] = view([colony({
      security: 0.34, extractors: [extractor(RA)], factories: [{ outputTypeId: XAB, count: 1 }],
      stock: [{ typeId: PA, amount: 1920 }, { typeId: PB, amount: 960 }],
    })]).colonies;
    expect(only).toMatchObject({
      key: "1:100", characterName: "Ann", planetName: "Jita I", planetType: "Barren", ccLevel: 4,
      sec: "0.3", secClass: "sec-low", extracting: "Raw A", lastUpdate: iso(T0),
      stock: ["Processed A · 1.9k", "Processed B · 960"],
    });
    const phase = only!.phases[1]!;
    expect(phase.factories).toEqual(["1 × Refined AB · 100% of full rate"]);
    expect(phase.imports).toEqual([
      { text: "Processed A · 960 a day · 1.9k in stock", runsOutAt: iso(T0 + 48 * HOUR) },
      { text: "Processed B · 960 a day · 960 in stock", runsOutAt: iso(T0 + 24 * HOUR) },
    ]);
    expect(phase.exports[0]).toBe("Raw A · 57k a day · 285k ISK at Jita buy");
    expect(phase.due).toEqual([
      { reason: "extractor", at: iso(T0 + 72 * HOUR) },
      { reason: "inputs", at: iso(T0 + 48 * HOUR) },
      { reason: "inputs", at: iso(T0 + 24 * HOUR) },
    ]);
    expect(phase.loss).toBe(false);
  });

  it("counts the slots and asks for the missing scope", () => {
    const shown = coloniesView({ characters: [ann, bo], colonies: [colony()] }, PRICED);
    expect(shown.used).toBe("1 of 7");
    expect(shown.characters).toEqual([
      { id: 1, name: "Ann", slots: "1 of 5 colonies", checkedAt: null },
      { id: 2, name: "Bo", slots: "0 of 2 colonies", checkedAt: iso(T0) },
    ]);
    expect(shown.scopeNotice).toBe("1 character needs to log in again so PI can read their colonies: Bo.");
    expect(shown.empty).toBeNull();
    expect(shown.notes).toEqual(COLONIES_NOTES);
    expect(view([]).scopeNotice).toBeNull();
  });

  it("adds all colonies up by phase", () => {
    const shown = view([
      colony({ extractors: [extractor(RA)] }),
      colony({ planetId: 101, extractors: [extractor(RA, T0 + HOUR)] }),
    ]);
    expect(shown.totals.map(({ from, isk }) => ({ from, isk }))).toEqual([
      { from: null, isk: "0" },
      { from: iso(T0), isk: "285k" },
      { from: iso(T0 + HOUR), isk: "569.9k" },
      { from: iso(T0 + 72 * HOUR), isk: "285k" },
      { from: iso(T0 + 73 * HOUR), isk: "0" },
    ]);
    expect(shown.totals[0]!.note).toBe("before customs tax and fees");
  });

  it("has no totals or colonies without colonies, and still the characters", () => {
    const shown = view([]);
    expect(shown.empty).toBe(COLONIES_EMPTY);
    expect(shown.totals).toEqual([]);
    expect(shown.colonies).toEqual([]);
    expect(shown.used).toBe("0 of 5");
    expect(shown.characters).toHaveLength(1);
  });

  it("marks a figure short of a price, and names the goods", () => {
    const some = view([colony({ extractors: [extractor(RA), extractor(RB)] })]);
    expect(some.colonies[0]!.phases[1]).toMatchObject({ isk: "285k*", unpriced: "No price for Raw B" });
    expect(some.totals[1]!.note).toBe("before customs tax and fees · some goods have no price");
    expect(some.notes).toEqual([PARTIAL_NOTE, ...COLONIES_NOTES]);

    const none = view([colony({ extractors: [extractor(RB)] })]);
    expect(none.colonies[0]!.phases[1]).toMatchObject({ isk: "—", unpriced: "No price for Raw B" });
    expect(none.totals[1]!.isk).toBe("—");
    expect(none.notes).toEqual(COLONIES_NOTES);
    expect(view([colony({ extractors: [extractor(RA)] })]).colonies[0]!.phases[1]!.unpriced).toBeNull();
  });

  it("asks for a program for an extractor without one", () => {
    const [only] = view([colony({ extractors: [emptyExtractor] })]).colonies;
    expect(only!.phases).toHaveLength(1);
    expect(only!.phases[0]!.due[0]).toEqual({ reason: "noProgram", at: null });
    expect(only!.extractors).toEqual([{ text: "No program", endsAt: null }]);
    expect(only!.extracting).toBe("—");
  });

  it("says why a colony waits for nothing", () => {
    const [unknown, empty] = view([colony({ factories: [{ outputTypeId: null, count: 2 }] }), colony({ planetId: 101 })]).colonies;
    expect(unknown!.phases).toMatchObject([{ due: [], idle: "Recipe not known" }]);
    expect(empty!.phases).toMatchObject([{ due: [], idle: "Nothing running" }]);
  });

  it("agrees with the page at every moment", () => {
    const colonies = [
      colony({ planetId: 1, extractors: [extractor(RA)] }),
      colony({
        planetId: 2, factories: [{ outputTypeId: XAB, count: 3 }], extractors: [extractor(RA, T0 + HOUR)],
        stock: [{ typeId: PA, amount: 5000 }, { typeId: PB, amount: 1000 }],
      }),
      colony({ planetId: 3, extractors: [emptyExtractor] }),
    ];
    const { recipes, prices } = indexesOf(PRICED.products);
    const index = indexProducts(PRICED.products);
    const shown = view(colonies).colonies;

    for (const at of [T0 - HOUR, T0, T0 + 36 * HOUR, T0 + 72 * HOUR, T0 + 72 * HOUR + 7 * 24 * HOUR]) {
      colonies.forEach((c, i) => {
        const phase: PiColonyView["phases"][number] = shown[i]!.phases.filter((p) => p.from === null || Date.parse(p.from) <= at).at(-1)!;
        const flow = colonyFlow(c, recipes, at);
        const { perDay, unpriced } = colonyValue(flow, prices);
        expect(phase.making).toBe(goods(flow.exports.map((e) => e.typeId), index));
        expect(phase.isk).toBe(perDay === null ? "—" : `${piMoney(perDay)}${unpriced.length > 0 ? "*" : ""}`);
        expect(phase.loss).toBe(perDay !== null && perDay < 0);
        const first = phase.due.map((d) => ({ reason: d.reason, atMs: d.at === null ? at : Date.parse(d.at) }))
          .sort((a, b) => a.atMs - b.atMs)[0];
        const attention = colonyAttention(c, flow, at);
        expect(first ?? { reason: "idle", atMs: null }).toEqual({ reason: attention.reason, atMs: attention.atMs });
      });
    }
  });
});
