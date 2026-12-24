// The Market tab as the app shows it, in the page's words. Pure.
import { grouped } from "../../view/format.js";
import { piCellPrice } from "../format.js";
import { PI_TIER_LABELS } from "../groups.js";
import { FINAL_PRODUCT, iskOrDash, onMarketText, perCycleText, PI_LOADING, spreadText, volumeText } from "../market-words.js";
import { indexProducts, type ProductIndex } from "../planner/fit.js";
import { nameOf } from "../planner/words.js";
import { priceFor, usedIn } from "../relations.js";
import type { PiMarketData, PiProduct } from "../types.js";

const DASH = "—";

export interface PiFact { label: string; value: string }

export interface PiMarketView {
  /** ISO; the oldest Jita answer among the products. Null: no prices yet. */
  pricesAt: string | null;
  /** The page's sentence while the game data is missing; `tiers` is then empty. */
  empty: string | null;
  /** Raw, Processed, Refined, Specialized, Advanced. */
  tiers: { label: string; products: PiMarketProduct[] }[];
}

export interface PiMarketProduct {
  typeId: number; name: string;
  /** The row's price in each mode, "450 ISK" or "—". */
  sell: string; buy: string; split: string;
  /** Sell, Buy, Spread, 5% sell, 5% buy. */
  figures: PiFact[];
  /** On market; Made from or Found on; Used in; Volume. */
  facts: PiFact[];
}

function productView(product: PiProduct, market: PiMarketData, index: ProductIndex): PiMarketProduct {
  const { typeId, name, price, recipe } = product;
  const source = (): PiFact => {
    if (recipe === null) {
      const planets = market.planetTypes.filter((p) => product.planetTypeIds.includes(p.typeId)).map((p) => p.name);
      return { label: "Found on", value: planets.join(", ") || DASH };
    }
    const inputs = recipe.inputs.map((i) => `${nameOf(index, i.typeId)} ×${grouped(i.quantity)}`).join(", ");
    return { label: "Made from", value: `${inputs} → ${perCycleText(recipe)}` };
  };
  return {
    typeId,
    name,
    sell: piCellPrice(priceFor(price, "sell")),
    buy: piCellPrice(priceFor(price, "buy")),
    split: piCellPrice(priceFor(price, "split")),
    figures: [
      { label: "Sell", value: iskOrDash(price?.sell) },
      { label: "Buy", value: iskOrDash(price?.buy) },
      { label: "Spread", value: spreadText(price) },
      { label: "5% sell", value: iskOrDash(price?.sellPercentile) },
      { label: "5% buy", value: iskOrDash(price?.buyPercentile) },
    ],
    facts: [
      { label: "On market", value: onMarketText(price) },
      source(),
      { label: "Used in", value: usedIn(market.products, typeId).map((id) => nameOf(index, id)).join(", ") || FINAL_PRODUCT },
      { label: "Volume", value: volumeText(product.volume) },
    ],
  };
}

export function marketView(market: PiMarketData): PiMarketView {
  if (market.products.length === 0) return { pricesAt: market.pricesAsOf, empty: PI_LOADING, tiers: [] };
  const index = indexProducts(market.products);
  return {
    pricesAt: market.pricesAsOf,
    empty: null,
    tiers: PI_TIER_LABELS.map((label, tier) => ({
      label,
      products: market.products.filter((p) => p.tier === tier).map((p) => productView(p, market, index)),
    })),
  };
}
