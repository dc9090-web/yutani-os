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

/** The type ids of one planet type's colony buildings. */
export interface PiBuildingTypes {
  ecu: number;
  basic: number;
  advanced: number;
  /** null where the planet type has none. */
  hightech: number | null;
  storage: number;
  launchpad: number;
}

export interface PiMarketData {
  products: PiProduct[];
  planetTypes: PiPlanetType[];
  /** Building type ids by planet type id. */
  buildings: Record<number, PiBuildingTypes>;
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

export interface PiSystemPlanet { id: number; typeId: number; /** 1-based celestial index. */ index: number }

export interface PiSystem {
  id: number;
  name: string;
  security: number;
  /** Stargate jumps from Jita on a shortest route. */
  jumps: number;
  /** Systems entered on that route that are not high-sec, the destination included. */
  lowsecJumps: number;
  /** Planets of the eight PI planet types, by index. */
  planets: PiSystemPlanet[];
}

/** What the owner read in-game for a planet's customs office. */
export interface PlanetObservation { planetId: number; /** Fraction. */ customsTax: number; npcOffice: boolean }

/** One reading of the in-game extractor window. */
export interface ResourceObservation {
  planetId: number;
  typeId: number;
  unitsPerHour: number;
  heads: number;
  programHours: number;
  /** Set when a colony measured it rather than the owner typing it. */
  colony?: { characterName: string };
}

export interface PiObservations { planets: PlanetObservation[]; resources: ResourceObservation[] }
