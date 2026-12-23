// The shapes the PI page works with. Only type imports: the client bundle uses this file.
import type { PiTier } from "./groups.js";

export interface PiRecipe {
  cycleSeconds: number;
  outputQuantity: number;
  inputs: { typeId: number; quantity: number }[];
}

export interface PiPrice {
  sell: number | null;
  buy: number | null;
  sellPercentile: number | null;
  buyPercentile: number | null;
  sellVolume: number | null;
  buyVolume: number | null;
  sellOrders: number | null;
  buyOrders: number | null;
  /** ISO time Fuzzwork last answered for this type. A type it never answered has no `PiPrice` at all. */
  jitaAt: string;
}

export interface PiProduct {
  typeId: number;
  name: string;
  tier: PiTier;
  /** m³ per unit. */
  volume: number | null;
  /** null for raw resources. */
  recipe: PiRecipe | null;
  /** Raw resources: the planet types that yield it. Empty for everything else. */
  planetTypeIds: number[];
  price: PiPrice | null;
}

export interface PiPlanetType {
  typeId: number;
  /** "Barren", not "Planet (Barren)". */
  name: string;
}

export interface PiMarketData {
  products: PiProduct[];
  planetTypes: PiPlanetType[];
  /** Oldest jitaAt among priced products. */
  pricesAsOf: string | null;
}

export type PiPriceMode = "sell" | "buy" | "split";

export interface PlannerCharacter {
  id: number;
  name: string;
  /** Command Center Upgrades level, 0..5. */
  ccLevel: number;
  /** Colonies allowed: Interplanetary Consolidation + 1. */
  planets: number;
  customsCodeExpertise: number;
  accounting: number;
  brokerRelations: number;
}
