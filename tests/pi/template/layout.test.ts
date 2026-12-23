import { describe, expect, it } from "vitest";
import { indexProducts, type Fit } from "../../../src/lib/pi/planner/fit.js";
import { BUILDING } from "../../../src/lib/pi/planner/rules.js";
import { hexAt, positionOf } from "../../../src/lib/pi/template/grid.js";
import { layoutFor, type Layout, type LayoutRoute, type PinRole } from "../../../src/lib/pi/template/layout.js";
import { PA, PB, PC, PRODUCTS, RA, RB, SP2, XAB, XAC } from "../planner/fixtures.js";
import { deepFactory, factory, fitWith, index, pinCount, RATE, toProcessed, toRefined } from "./fixtures.js";

const HUBS: PinRole[] = ["storage", "launchpad"];
const lay = (fit: Fit, productId: number, idx = index) => layoutFor(fit, productId, idx, RATE)!;
const pin = (layout: Layout, number: number) => layout.pins[number - 1]!;
/** Numbers of the pins that fit. */
const numbers = (layout: Layout, role: PinRole, typeId?: number) =>
  layout.pins.flatMap((p, i) => (p.role === role && (typeId === undefined || p.typeId === typeId) ? [i + 1] : []));
const from = (layout: Layout, number: number) => layout.routes.filter((r) => r.path[0] === number);
const to = (layout: Layout, number: number) => layout.routes.filter((r) => r.path.at(-1) === number);

const CASES: [string, Fit, number][] = [
  ["extraction to a processed product", toProcessed, PA],
  ["extraction to a refined product", toRefined, XAB],
  ["a factory", factory, XAB],
  ["a factory two stages deep", deepFactory, SP2],
];

describe.each(CASES)("%s", (_, fit, productId) => {
  const layout = lay(fit, productId);

  it("has exactly the fit's buildings and heads", () => {
    const { ecus, heads, basic, advanced, hightech, launchpads, storage } = fit.buildings;
    const count = (role: PinRole) => numbers(layout, role).length;
    expect({
      ecus: count("ecu"), basic: count("basic"), advanced: count("advanced"), hightech: count("hightech"),
      launchpads: count("launchpad"), storage: count("storage"),
      heads: layout.pins.reduce((sum, p) => sum + p.heads, 0),
    }).toEqual({ ecus, heads, basic, advanced, hightech, launchpads, storage });
  });

  it("stands the buildings along the spiral, hubs first and control units last", () => {
    expect(layout.pins.map(({ la, lo }) => ({ la, lo }))).toEqual(layout.pins.map((_, n) => positionOf(hexAt(n))));
    const group = layout.pins.map((p) => (HUBS.includes(p.role) ? 0 : p.role === "ecu" ? 2 : 1));
    expect(group).toEqual([...group].sort((a, b) => a - b));
  });

  it("links every building but the centre to one before it", () => {
    expect(layout.pins[0]!.parent).toBeNull();
    expect(layout.links).toHaveLength(pinCount(fit) - 1);
    layout.links.forEach((link, i) => {
      expect(link).toMatchObject({ a: pin(layout, i + 2).parent, b: i + 2 });
      expect(link.a).toBeLessThan(link.b);
    });
  });

  it("routes only over links, passing no building twice", () => {
    const linked = new Set(layout.links.flatMap(({ a, b }) => [`${a}-${b}`, `${b}-${a}`]));
    for (const { path } of layout.routes) {
      expect(path.length).toBeGreaterThan(1);
      expect(new Set(path).size).toBe(path.length);
      for (let i = 1; i < path.length; i++) expect(linked).toContain(`${path[i - 1]}-${path[i]}`);
    }
  });

  it("feeds every factory its whole recipe and takes away what it makes", () => {
    layout.pins.forEach((p, i) => {
      if (HUBS.includes(p.role) || p.role === "ecu") return;
      const { recipe } = index.get(p.typeId!)!;
      const fed = to(layout, i + 1).filter((r) => r.typeId !== p.typeId);
      expect(fed.map(({ typeId, quantity }) => ({ typeId, quantity }))).toEqual(recipe!.inputs);
      const [sent, ...more] = from(layout, i + 1);
      expect(more).toEqual([]);
      expect(sent).toMatchObject({ typeId: p.typeId, quantity: recipe!.outputQuantity });
      expect(HUBS).toContain(pin(layout, sent!.path.at(-1)!).role);
    });
  });
});

describe("extraction to a processed product", () => {
  const layout = lay(toProcessed, PA);

  it("splits the heads ten to a control unit, the rest on the last", () => {
    expect(numbers(layout, "ecu").map((n) => pin(layout, n).heads)).toEqual([10, 10, 4]);
  });

  it("sends the raw to the centre and on to each factory", () => {
    for (const n of numbers(layout, "ecu", RA)) {
      const heads = pin(layout, n).heads;
      expect(from(layout, n)).toEqual([
        { path: expect.any(Array), typeId: RA, quantity: heads * 3000, unitsPerHour: heads * RATE * 2 },
      ]);
      expect(from(layout, n)[0]!.path.at(-1)).toBe(1);
    }
    for (const n of numbers(layout, "basic")) {
      expect(to(layout, n)).toEqual([{ path: [1, n], typeId: RA, quantity: 3000, unitsPerHour: 6000 }]);
      expect(from(layout, n)).toEqual([{ path: [n, 1], typeId: PA, quantity: 20, unitsPerHour: 40 }]);
    }
  });
});

describe("extraction to a refined product", () => {
  const layout = lay(toRefined, XAB);

  it("puts the storage facility in the centre and the last stage nearest to the hubs", () => {
    expect(layout.pins.map((p) => [p.role, p.typeId])).toEqual([
      ["storage", null], ["launchpad", null],
      ["advanced", XAB], ["advanced", XAB],
      ["basic", PA], ["basic", PA], ["basic", PB], ["basic", PB],
      ["ecu", RA], ["ecu", RB],
    ]);
  });

  it("gives each raw only to the factories that use it", () => {
    const users = (typeId: number) =>
      layout.routes.filter((r) => r.typeId === typeId && r.path[0] === 1).map((r) => r.path.at(-1));
    expect(users(RA)).toEqual(numbers(layout, "basic", PA));
    expect(users(RB)).toEqual(numbers(layout, "basic", PB));
  });

  it("passes processed goods through the centre, and only the refined product to other hubs", () => {
    for (const made of [PA, PB]) {
      const routes = layout.routes.filter((r) => r.typeId === made);
      expect(routes.filter((r) => r.path.at(-1) === 1).map((r) => r.path[0])).toEqual(numbers(layout, "basic", made));
      expect(routes.filter((r) => r.path[0] === 1).map((r) => r.path.at(-1))).toEqual(numbers(layout, "advanced"));
    }
    const [launchpad] = numbers(layout, "launchpad");
    expect(new Set(to(layout, launchpad!).map((r) => r.typeId))).toEqual(new Set([XAB]));
  });
});

describe("a factory with several hubs", () => {
  const capacityOf = (role: PinRole) => (HUBS.includes(role) ? BUILDING[role as "storage" | "launchpad"].capacity! : 0);

  /** Each hub's part of the goods moved at the given end of their routes, and of the capacity. */
  function shares(layout: Layout, typeIds: number[], end: 0 | -1, idx = index) {
    const routes = layout.routes.filter((r) => typeIds.includes(r.typeId));
    const m3 = (r: LayoutRoute) => r.unitsPerHour * idx.get(r.typeId)!.volume!;
    const total = routes.reduce((sum, r) => sum + m3(r), 0);
    const room = layout.pins.reduce((sum, p) => sum + capacityOf(p.role), 0);
    const hubs = layout.pins.flatMap((p, i) => (HUBS.includes(p.role) ? [i + 1] : [])).map((n) => ({
      goods: routes.filter((r) => r.path.at(end) === n).reduce((sum, r) => sum + m3(r), 0) / total,
      capacity: capacityOf(pin(layout, n).role) / room,
    }));
    return { hubs, oneRoute: Math.max(...routes.map(m3)) / total + 1e-9 };
  }

  it("shares bought inputs and output by volume, to within one route", () => {
    const fit = fitWith({ advanced: 22, launchpads: 1, storage: 2 }, [{ typeId: XAB, kind: "advanced", count: 22 }]);
    const layout = lay(fit, XAB);
    for (const { hubs, oneRoute } of [shares(layout, [PA, PB], 0), shares(layout, [XAB], -1)]) {
      expect(hubs).toHaveLength(3);
      for (const { goods, capacity } of hubs) expect(Math.abs(goods - capacity)).toBeLessThanOrEqual(oneRoute);
    }
  });

  it("uses every hub it can when there are more hubs than factories", () => {
    const ADV = 51;
    const idx = indexProducts([...PRODUCTS, {
      typeId: ADV, name: "Advanced", tier: 4, volume: 50, planetTypeIds: [], price: null,
      recipe: {
        cycleSeconds: 3600, outputQuantity: 1,
        inputs: [{ typeId: SP2, quantity: 6 }, { typeId: XAB, quantity: 6 }, { typeId: PA, quantity: 40 }],
      },
    }]);
    const fit = fitWith({ hightech: 3, launchpads: 1, storage: 5 }, [{ typeId: ADV, kind: "hightech", count: 3 }]);
    const layout = lay(fit, ADV, idx);

    const bought = shares(layout, [SP2, XAB, PA], 0, idx);
    expect(bought.hubs).toHaveLength(6);
    for (const { goods, capacity } of bought.hubs) {
      expect(goods).toBeGreaterThan(0);
      expect(goods - capacity).toBeLessThanOrEqual(bought.oneRoute);
    }
    // Three plants can send to three hubs.
    expect(shares(layout, [ADV], -1, idx).hubs.filter((h) => h.goods > 0)).toHaveLength(3);
    expect(lay(fit, ADV, idx)).toEqual(layout);
  });

  it("takes the hubs in turn for goods without a volume", () => {
    const idx = indexProducts(PRODUCTS.map((p) => ({ ...p, volume: null })));
    const layout = lay(factory, XAB, idx);
    for (const n of [1, 2, 3]) {
      expect(from(layout, n).length).toBeGreaterThanOrEqual(10);
      expect(to(layout, n).length).toBeGreaterThanOrEqual(5);
    }
  });
});

describe("a factory two stages deep", () => {
  it("brings bought goods from the hubs and hands refined ones over in the centre", () => {
    const layout = lay(deepFactory, SP2);
    const ends = (typeId: number, end: 0 | -1) =>
      new Set(layout.routes.filter((r) => r.typeId === typeId).map((r) => r.path.at(end)!));
    for (const bought of [PA, PB, PC]) expect(ends(bought, 0)).toEqual(new Set([1, 2, 3]));
    for (const made of [XAB, XAC]) {
      const routes = layout.routes.filter((r) => r.typeId === made);
      expect(routes.every((r) => r.path[0] === 1 || r.path.at(-1) === 1)).toBe(true);
    }
    expect(ends(SP2, -1)).toEqual(new Set([1, 2, 3]));
  });
});

describe("paths", () => {
  it("turn at the first building both ends' links share", () => {
    // Six launchpads fill ring 1 but for its last place, so factories in ring 2 hang off launchpads.
    const fit = fitWith({ advanced: 13, launchpads: 6 }, [{ typeId: XAB, kind: "advanced", count: 13 }]);
    const layout = lay(fit, XAB);
    const direct = layout.routes.filter((r) => r.path.length === 2 && !r.path.includes(1));
    expect(direct.length).toBeGreaterThan(0);
    for (const { path } of layout.routes) {
      if (!path.includes(1)) continue;
      // A path through the centre joins two different branches.
      const at = path.indexOf(1);
      expect(path[at - 1]).not.toBe(path[at + 1]);
    }
  });
});

describe("link levels", () => {
  /** One factory on one launchpad, fed `m3` an hour of a single input and sending nothing of size. */
  function levelFor(m3: number): number {
    const idx = indexProducts(PRODUCTS.map((p) => {
      if (p.typeId === RA) return { ...p, volume: m3 / 6000 };
      return p.typeId === PA ? { ...p, volume: null } : p;
    }));
    const fit = fitWith({ basic: 1, launchpads: 1 }, [{ typeId: PA, kind: "basic", count: 1 }]);
    const { links } = layoutFor(fit, PA, idx, RATE)!;
    expect(links).toHaveLength(1);
    return links[0]!.level;
  }

  it("rises with each doubling of 1250 m³ an hour", () => {
    expect([600, 1240, 1260, 2490, 2510, 5010].map(levelFor)).toEqual([0, 0, 1, 1, 2, 3]);
  });

  it("adds up every route over a link, both ways", () => {
    const idx = indexProducts(PRODUCTS.map((p) => (p.typeId === PA || p.typeId === XAB ? { ...p, volume: 20 } : p)));
    const fit = fitWith({ advanced: 1, launchpads: 1 }, [{ typeId: XAB, kind: "advanced", count: 1 }]);
    // 40 × 20 m³ of A, 40 × 0.19 of B and 5 × 20 out: 908. With 5 × 90 out: 1258.
    expect(layoutFor(fit, XAB, idx, RATE)!.links[0]!.level).toBe(0);
    const heavier = indexProducts([...idx.values()].map((p) => (p.typeId === XAB ? { ...p, volume: 90 } : p)));
    expect(layoutFor(fit, XAB, heavier, RATE)!.links[0]!.level).toBe(1);
  });
});

it("is null when a factory's product has no recipe", () => {
  const without = indexProducts(PRODUCTS.map((p) => (p.typeId === XAC ? { ...p, recipe: null } : p)));
  expect(layoutFor(deepFactory, SP2, without, RATE)).toBeNull();
  expect(layoutFor(toProcessed, PA, indexProducts([]), RATE)).toBeNull();
});
