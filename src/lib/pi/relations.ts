// Which products feed which, what a set of planet types can produce, and price
// arithmetic. Pure, no server imports: the client bundle uses this file.
import type { PiPrice, PiPriceMode, PiProduct } from "./types.js";

/** Type ids of the direct inputs, in recipe order. Empty for raw or unknown products. */
export function inputsOf(products: PiProduct[], typeId: number): number[] {
  const product = products.find((p) => p.typeId === typeId);
  return product?.recipe?.inputs.map((i) => i.typeId) ?? [];
}

/** Type ids of the products whose recipe lists `typeId` as an input. */
export function usedIn(products: PiProduct[], typeId: number): number[] {
  return products.filter((p) => p.recipe?.inputs.some((i) => i.typeId === typeId)).map((p) => p.typeId);
}

/**
 * Raw resources any enabled planet type yields, plus everything whose inputs are
 * all producible. Grows the set until a pass adds nothing, so a recipe cycle
 * with no raw source stays out and cannot loop. A recipe with no inputs is bad data and stays out too.
 */
export function producible(products: PiProduct[], enabledPlanetTypeIds: ReadonlySet<number>): Set<number> {
  const result = new Set(
    products
      .filter((p) => !p.recipe && p.planetTypeIds.some((id) => enabledPlanetTypeIds.has(id)))
      .map((p) => p.typeId),
  );
  let size: number;
  do {
    size = result.size;
    for (const p of products) {
      if (p.recipe?.inputs.length && p.recipe.inputs.every((i) => result.has(i.typeId))) result.add(p.typeId);
    }
  } while (result.size > size);
  return result;
}

/** The price shown for a mode; split is the midpoint and needs both sides. */
export function priceFor(price: PiPrice | null, mode: PiPriceMode): number | null {
  if (!price) return null;
  if (mode !== "split") return price[mode];
  return price.sell === null || price.buy === null ? null : (price.sell + price.buy) / 2;
}

/** Sell minus buy as a percentage of sell; needs both sides. */
export function spreadPct(price: PiPrice | null): number | null {
  if (!price || price.sell === null || price.buy === null) return null;
  return ((price.sell - price.buy) / price.sell) * 100;
}
