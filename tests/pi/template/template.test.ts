import { describe, expect, it } from "vitest";
import { indexProducts, type Fit } from "../../../src/lib/pi/planner/fit.js";
import { templateFor, type TemplateInput } from "../../../src/lib/pi/template/template.js";
import { PA, RA, RB, XAB } from "../planner/fixtures.js";
import { BARREN, deepFactory, factory, fitWith, index, pinCount, RATE, toProcessed, toRefined } from "./fixtures.js";

interface Parsed {
  CmdCtrLv: number; Cmt: string; Diam: number; Pln: number;
  L: { D: number; Lv: number; S: number }[];
  P: { H: number; La: number; Lo: number; S: number | null; T: number }[];
  R: { P: number[]; Q: number; T: number }[];
}

const input = (fit: Fit, productId: number, over: Partial<TemplateInput> = {}): TemplateInput => ({
  name: "Yutani · Extract Refined AB · Barren · L5", ccLevel: 5, planetTypeId: 2016,
  productId, fit, index, buildings: BARREN, ratePerHeadHour: RATE, ...over,
});
const parse = (text: string | null): Parsed => JSON.parse(text!);

describe("templateFor", () => {
  const text = templateFor(input(toRefined, XAB));
  const parsed = parse(text);

  it("writes EVE's keys, and the diameter as a decimal", () => {
    expect(Object.keys(parsed)).toEqual(["CmdCtrLv", "Cmt", "Diam", "L", "P", "Pln", "R"]);
    expect(Object.keys(parsed.P[0]!)).toEqual(["H", "La", "Lo", "S", "T"]);
    expect(Object.keys(parsed.L[0]!)).toEqual(["D", "Lv", "S"]);
    expect(Object.keys(parsed.R[0]!)).toEqual(["P", "Q", "T"]);
    expect(text).toContain('"Diam":8160.0,');
    expect(parsed).toMatchObject({ CmdCtrLv: 5, Cmt: "Yutani · Extract Refined AB · Barren · L5", Diam: 8160, Pln: 2016 });
  });

  it("leaves a name that looks like the diameter alone", () => {
    const name = 'x","Diam":8160,"y';
    expect(parse(templateFor(input(toRefined, XAB, { name })))).toMatchObject({ Cmt: name, Diam: 8160 });
  });

  it("uses the planet type's buildings, with what each makes or extracts", () => {
    const { ecu, basic, advanced, storage, launchpad } = BARREN;
    expect(parsed.P.map(({ T, S, H }) => [T, S, H])).toEqual([
      [storage, null, 0], [launchpad, null, 0],
      [advanced, XAB, 0], [advanced, XAB, 0],
      [basic, PA, 0], [basic, PA, 0], [basic, 22, 0], [basic, 22, 0],
      [ecu, RA, 7], [ecu, RB, 7],
    ]);
  });

  it.each([["extraction", toProcessed, PA], ["factory", factory, XAB], ["deep factory", deepFactory, 41]] as const)(
    "numbers the buildings from 1 and writes at most five decimals: %s", (_, fit, productId) => {
      const { P, L, R } = parse(templateFor(input(fit, productId)));
      expect(P).toHaveLength(pinCount(fit));
      for (const { La, Lo } of P) {
        expect(String(La)).toMatch(/^\d\.\d{1,5}$/);
        expect(String(Lo)).toMatch(/^\d\.\d{1,5}$/);
      }
      const used = [...L.flatMap(({ S, D }) => [S, D]), ...R.flatMap((r) => r.P)];
      expect(Math.min(...used)).toBe(1);
      expect(Math.max(...used)).toBe(P.length);
      expect(used.every(Number.isInteger)).toBe(true);
      expect(R.every(({ Q }) => Number.isInteger(Q) && Q > 0)).toBe(true);
    });

  it("is null where the planet type has no high-tech plant and the setup needs one", () => {
    const plant = fitWith({ hightech: 1, launchpads: 1 }, [{ typeId: XAB, kind: "hightech", count: 1 }]);
    expect(templateFor(input(plant, XAB, { buildings: { ...BARREN, hightech: null } }))).toBeNull();
    expect(parse(templateFor(input(plant, XAB))).P[1]!.T).toBe(BARREN.hightech);
    // One that needs none does not mind.
    expect(templateFor(input(factory, XAB, { buildings: { ...BARREN, hightech: null } }))).not.toBeNull();
  });

  it("is null when the setup cannot be laid out", () => {
    expect(templateFor(input(factory, XAB, { index: indexProducts([]) }))).toBeNull();
  });

  it("gives the same text for the same setup", () => {
    expect(templateFor(input(toRefined, XAB))).toBe(text);
  });

  it("writes a small setup out in full", () => {
    const small = fitWith(
      { ecus: 1, heads: 4, basic: 1, launchpads: 1 },
      [{ typeId: PA, kind: "basic", count: 1 }], [{ typeId: RA, heads: 4 }]);
    expect(templateFor(input(small, PA, { name: "Small", ccLevel: 2 }))).toMatchInlineSnapshot(`"{"CmdCtrLv":2,"Cmt":"Small","Diam":8160.0,"L":[{"D":2,"Lv":0,"S":1},{"D":3,"Lv":0,"S":1}],"P":[{"H":0,"La":1.5708,"Lo":3.14159,"S":null,"T":2544},{"H":0,"La":1.5708,"Lo":3.15409,"S":21,"T":2473},{"H":4,"La":1.58162,"Lo":3.14784,"S":11,"T":2848}],"Pln":2016,"R":[{"P":[3,1],"Q":12000,"T":11},{"P":[1,2],"Q":3000,"T":11},{"P":[2,1],"Q":20,"T":21}]}"`);
  });
});
