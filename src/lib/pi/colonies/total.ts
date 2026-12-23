// What all colonies make together, for the Planner tab. Pure and client-safe.
import type { PiProduct } from "../types.js";
import { colonyFlow, type RecipeIndex } from "./flow.js";
import type { Colony } from "./types.js";
import { colonyValue, type PriceIndex } from "./value.js";

/** The two indexes the model needs, from the market's products. */
export function indexesOf(products: PiProduct[]): { recipes: RecipeIndex; prices: PriceIndex } {
  return {
    recipes: new Map(products.map((p) => [p.typeId, p])),
    prices: new Map(products.flatMap(({ typeId, price }) => (price ? [[typeId, price] as const] : []))),
  };
}

/** Sum of every colony's `colonyValue(...).perDay` at `atMs`; null when there are no colonies. */
export function coloniesPerDay(colonies: Colony[], products: PiProduct[], atMs: number): number | null {
  if (colonies.length === 0) return null;
  const { recipes, prices } = indexesOf(products);
  return colonies.reduce((sum, c) => sum + colonyValue(colonyFlow(c, recipes, atMs), prices).perDay, 0);
}
