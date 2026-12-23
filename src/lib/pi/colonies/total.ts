// What all colonies make together. Pure and client-safe.
import type { PiProduct } from "../types.js";
import { colonyFlow, type RecipeIndex } from "./flow.js";
import type { Colony } from "./types.js";
import { colonyValue, type ColonyValue, type PriceIndex } from "./value.js";

/** The two indexes the model needs, from the market's products. */
export function indexesOf(products: PiProduct[]): { recipes: RecipeIndex; prices: PriceIndex } {
  return {
    recipes: new Map(products.map((p) => [p.typeId, p])),
    prices: new Map(products.flatMap(({ typeId, price }) => (price ? [[typeId, price] as const] : []))),
  };
}

export interface ColoniesTotal {
  /** ISK; null when goods are made and none of them has a price. */
  perDay: number | null;
  someUnpriced: boolean;
}

/** The sum of the values that are known. */
export function totalValue(values: Pick<ColonyValue, "perDay" | "unpriced">[]): ColoniesTotal {
  const someUnpriced = values.some((v) => v.unpriced.length > 0);
  const known = values.flatMap((v) => v.perDay ?? []);
  // Without a price missing, no value at all means that nothing is made: zero, and not unknown.
  const perDay = known.length === 0 && someUnpriced ? null : known.reduce((sum, v) => sum + v, 0);
  return { perDay, someUnpriced };
}

/** The colonies' total at `atMs`; null when there are no colonies. */
export function coloniesPerDay(colonies: Colony[], products: PiProduct[], atMs: number): ColoniesTotal | null {
  if (colonies.length === 0) return null;
  const { recipes, prices } = indexesOf(products);
  return totalValue(colonies.map((c) => colonyValue(colonyFlow(c, recipes, atMs), prices)));
}
