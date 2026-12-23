// Places a fit's buildings on the grid, links them in a tree to the centre and routes the goods.
// Pure and client-safe.
//
// The tree is what keeps the routes simple: between any two buildings there is one way, up the
// links to where the two branches meet and down again. Goods made and used on the planet change
// hands in the centre; bought inputs and the final product are shared by volume over all the hubs,
// which only together hold one reset's worth.
import { BUILDING, MAX_HEADS_PER_ECU } from "../planner/rules.js";
import type { Fit, ProductIndex } from "../planner/fit.js";
import { hexAt, parentOf, positionOf } from "./grid.js";

export type PinRole = "storage" | "launchpad" | "basic" | "advanced" | "hightech" | "ecu";

export interface LayoutPin {
  role: PinRole;
  /** What a factory makes, or the raw an ECU extracts. */
  typeId: number | null;
  heads: number;
  la: number;
  lo: number;
  /** 1-based number of the pin it links to; null for the centre. */
  parent: number | null;
}

export interface LayoutRoute {
  /** Pin numbers, from the source to the destination. */
  path: number[];
  typeId: number;
  /** Units per cycle. */
  quantity: number;
  unitsPerHour: number;
}

export interface Layout {
  pins: LayoutPin[];
  routes: LayoutRoute[];
  /** `a` is the pin nearer to the centre. */
  links: { a: number; b: number; level: number }[];
}

/** The number of the first pin. */
const CENTRE = 1;

/** Units per head an extractor's route is written for. The real figure comes from the program the owner starts. */
const EXTRACTOR_UNITS_PER_HEAD = 3000;
/** An extraction program starts at about twice its average rate. */
const EARLY_PROGRAM_FACTOR = 2;

/** m³ an hour a link carries at level 0; every level doubles it. */
const LINK_CAPACITY = 1250;

type Building = Pick<LayoutPin, "role" | "typeId" | "heads">;

function repeat(count: number, building: Building): Building[] {
  return Array.from({ length: count }, () => building);
}

/** The fit's buildings from the centre outwards: hubs, factories from the last stage to the first, control units. */
function buildingsInOrder({ buildings, facilities, headsByRaw }: Fit): Building[] {
  const storage: Building = { role: "storage", typeId: null, heads: 0 };
  const launchpad: Building = { role: "launchpad", typeId: null, heads: 0 };
  const central = Math.min(1, buildings.storage);
  return [
    ...repeat(central, storage),
    ...repeat(buildings.launchpads, launchpad),
    ...repeat(buildings.storage - central, storage),
    ...facilities.flatMap(({ typeId, kind, count }) => repeat(count, { role: kind, typeId, heads: 0 })),
    ...headsByRaw.flatMap(({ typeId, heads }) =>
      Array.from({ length: Math.ceil(heads / MAX_HEADS_PER_ECU) }, (_, i): Building => ({
        role: "ecu", typeId, heads: Math.min(MAX_HEADS_PER_ECU, heads - i * MAX_HEADS_PER_ECU),
      }))),
  ];
}

/** m³ a building shares in as a hub; 0 when it is not one. */
function capacityOf(role: PinRole): number {
  return role === "storage" || role === "launchpad" ? BUILDING[role].capacity! : 0;
}

/**
 * Hands out hubs one route at a time: the one with the least m³ an hour for its capacity, then the
 * fewest routes for its capacity (all there is to go by when volumes are missing), then the earliest.
 */
function hubSharer(pins: LayoutPin[]): (m3PerHour: number) => number {
  const hubs = pins.flatMap(({ role }, i) => {
    const capacity = capacityOf(role);
    return capacity > 0 ? [{ pin: i + 1, capacity, m3: 0, routes: 0 }] : [];
  });
  type Hub = (typeof hubs)[number];
  const compare = (a: Hub, b: Hub) =>
    a.m3 / a.capacity - b.m3 / b.capacity || a.routes / a.capacity - b.routes / b.capacity;
  return (m3PerHour) => {
    const hub = hubs.reduce((best, h) => (compare(h, best) < 0 ? h : best));
    hub.m3 += m3PerHour;
    hub.routes++;
    return hub.pin;
  };
}

/** `pin` and every pin its links lead through, up to the centre. */
function wayToCentre(pin: number, pins: LayoutPin[]): number[] {
  const way: number[] = [];
  for (let at: number | null = pin; at !== null; at = pins[at - 1]!.parent) way.push(at);
  return way;
}

/** The one way along the links: up to where the two branches meet, then down. */
function pathBetween(from: number, to: number, pins: LayoutPin[]): number[] {
  const up = wayToCentre(from, pins);
  const down = wayToCentre(to, pins);
  const meets = up.findIndex((pin) => down.includes(pin));
  return [...up.slice(0, meets + 1), ...down.slice(0, down.indexOf(up[meets]!)).reverse()];
}

/** The smallest link level that carries this many m³ an hour. */
function levelFor(load: number): number {
  let level = 0;
  while (LINK_CAPACITY * 2 ** level < load) level++;
  return level;
}

/** The level each link needs for everything routed over it, in both directions. */
function linksFor(pins: LayoutPin[], routes: LayoutRoute[], index: ProductIndex): Layout["links"] {
  // By the outer pin, which has only the one link towards the centre.
  const loads = new Map<number, number>();
  for (const { path, typeId, unitsPerHour } of routes) {
    const load = unitsPerHour * (index.get(typeId)?.volume ?? 0);
    path.slice(1).forEach((pin, i) => {
      const outer = pins[pin - 1]!.parent === path[i] ? pin : path[i]!;
      loads.set(outer, (loads.get(outer) ?? 0) + load);
    });
  }
  return pins.flatMap(({ parent }, i) =>
    parent === null ? [] : [{ a: parent, b: i + 1, level: levelFor(loads.get(i + 1) ?? 0) }]);
}

/** Null when something the fit makes has no recipe. */
export function layoutFor(
  fit: Fit,
  productId: number,
  index: ProductIndex,
  ratePerHeadHour: number,
): Layout | null {
  const pins = buildingsInOrder(fit).map((building, n): LayoutPin => {
    const parent = parentOf(n);
    return { ...building, ...positionOf(hexAt(n)), parent: parent === null ? null : parent + 1 };
  });
  const madeHere = new Set([...fit.facilities, ...fit.headsByRaw].map((x) => x.typeId));

  const routes: LayoutRoute[] = [];
  const route = (from: number, to: number, typeId: number, quantity: number, unitsPerHour: number) =>
    routes.push({ path: pathBetween(from, to, pins), typeId, quantity, unitsPerHour });

  pins.forEach(({ role, typeId, heads }, i) => {
    if (role !== "ecu") return;
    route(i + 1, CENTRE, typeId!, heads * EXTRACTOR_UNITS_PER_HEAD, heads * ratePerHeadHour * EARLY_PROGRAM_FACTOR);
  });

  const hubForInput = hubSharer(pins);
  const hubForProduct = hubSharer(pins);
  const m3 = (id: number, unitsPerHour: number) => unitsPerHour * (index.get(id)?.volume ?? 0);
  let next = fit.buildings.launchpads + fit.buildings.storage + 1;
  for (const { typeId, count } of fit.facilities) {
    const recipe = index.get(typeId)?.recipe;
    if (!recipe) return null;
    const perHour = (quantity: number) => (quantity * 3600) / recipe.cycleSeconds;
    for (let i = 0; i < count; i++) {
      const factory = next++;
      for (const input of recipe.inputs) {
        const units = perHour(input.quantity);
        const source = madeHere.has(input.typeId) ? CENTRE : hubForInput(m3(input.typeId, units));
        route(source, factory, input.typeId, input.quantity, units);
      }
      const units = perHour(recipe.outputQuantity);
      const destination = typeId === productId ? hubForProduct(m3(typeId, units)) : CENTRE;
      route(factory, destination, typeId, recipe.outputQuantity, units);
    }
  }

  return { pins, routes, links: linksFor(pins, routes, index) };
}
