import type { Colony, ColonyExtractor } from "../../../src/lib/pi/colonies/types.js";
import type { RecipeIndex } from "../../../src/lib/pi/colonies/flow.js";

export const T0 = Date.parse("2026-12-20T00:00:00Z");
export const HOUR = 3_600_000;
export const iso = (ms: number): string => new Date(ms).toISOString();

/** A three-day program of 36 two-hour cycles, 170973 units in all, installed at `installMs`. */
export function extractor(productTypeId: number, installMs = T0, over: Partial<ColonyExtractor> = {}): ColonyExtractor {
  return {
    productTypeId, heads: 5, qtyPerCycle: 1200, cycleSeconds: 7200,
    installAt: iso(installMs), expiryAt: iso(installMs + 72 * HOUR),
    ...over,
  };
}

export const emptyExtractor: ColonyExtractor = {
  productTypeId: null, heads: 0, qtyPerCycle: null, cycleSeconds: null, installAt: null, expiryAt: null,
};

export function colony(over: Partial<Colony> = {}): Colony {
  return {
    characterId: 1, characterName: "Ann", planetId: 100, planetName: "Jita I", planetType: "Barren",
    systemId: 30000142, systemName: "Jita", security: 0.9, ccLevel: 4, lastUpdate: iso(T0),
    extractors: [], factories: [], stock: [],
    ...over,
  };
}

/** Raw R (1) and S (2); P1 A (10) from R and B (11) from S; P2 C (20) and D (21), each from A and B. */
export const INDEX: RecipeIndex = new Map(
  ([
    [1, 0, null],
    [2, 0, null],
    [10, 1, { cycleSeconds: 1800, outputQuantity: 20, inputs: [{ typeId: 1, quantity: 3000 }] }],
    [11, 1, { cycleSeconds: 1800, outputQuantity: 20, inputs: [{ typeId: 2, quantity: 3000 }] }],
    [20, 2, { cycleSeconds: 3600, outputQuantity: 5, inputs: [{ typeId: 10, quantity: 40 }, { typeId: 11, quantity: 40 }] }],
    [21, 2, { cycleSeconds: 3600, outputQuantity: 5, inputs: [{ typeId: 10, quantity: 40 }, { typeId: 11, quantity: 40 }] }],
  ] as const).map(([typeId, tier, recipe]) => [typeId, { typeId, tier, recipe: recipe && { ...recipe, inputs: [...recipe.inputs] } }]),
);
