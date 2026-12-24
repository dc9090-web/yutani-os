// How the Market tab words a product's figures. Pure and client-safe.
import { grouped, isk } from "../view/format.js";
import { piUnits } from "./format.js";
import { spreadPct } from "./relations.js";
import type { PiPrice, PiRecipe } from "./types.js";

const DASH = "—";

export const PI_LOADING = "PI game data is still loading. It arrives a few minutes after an update; reload shortly.";

export const iskOrDash = (value: number | null | undefined): string => (value == null ? DASH : isk(value));

export function spreadText(price: PiPrice | null): string {
  const spread = spreadPct(price);
  return spread === null ? DASH : `${spread.toFixed(1)}%`;
}

/** Under "Used in" for a product no recipe takes. */
export const FINAL_PRODUCT = "nothing — a final product";

/** "0.19 m³ per unit". */
export const volumeText = (volume: number | null): string => `${volume === null ? DASH : grouped(volume)} m³ per unit`;

/** "1.2M units for sale (48 orders)": one side of the market. */
function side(volume: number | null, orders: number | null, what: string): string {
  const units = volume === null ? DASH : piUnits(volume);
  const count = orders === null ? DASH : grouped(orders);
  return `${units} units ${what} (${count} order${orders === 1 ? "" : "s"})`;
}

export function onMarketText(price: PiPrice | null): string {
  if (price === null) return DASH;
  return `${side(price.sellVolume, price.sellOrders, "for sale")} · ${side(price.buyVolume, price.buyOrders, "wanted")}`;
}

export function perCycleText({ cycleSeconds, outputQuantity }: PiRecipe): string {
  return `${outputQuantity} per ${cycleSeconds === 3600 ? "hour" : `${cycleSeconds / 60} min`}`;
}
