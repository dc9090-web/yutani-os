// The planner's settings and their validation. Pure and client-safe.
import { MAX_SEARCH_JUMPS } from "./map.js";
import { BARREN } from "./rules.js";

export interface PlannerSettings {
  /** 1..14. */
  resetDays: number;
  selling: "instant" | "orders";
  /** Character id; null = the lowest fees among the selected characters. */
  sellerId: number | null;
  /** Used by the plan only. */
  inputs: "bought" | "own";
  /** Raw units per head per hour at a 3-day program, 1..100 000. */
  lowsecRate: number;
  /** Fraction, 0..1. */
  lowsecTax: number;
  /** Fraction, 0..1. */
  highsecOwnerTax: number;
  /** Whole jumps from Jita, 1..MAX_SEARCH_JUMPS. */
  maxJumps: number;
  /** Fraction of the units on the book, 0.001..1. */
  shareCap: number;
  /** null = the default selection. */
  characterIds: number[] | null;
  /** Chosen systems in order; empty = the top-scored one. At most 10. */
  systemIds: number[];
  /** The planet type factory templates are written for. Default 2016 (Barren). */
  factoryPlanetTypeId: number;
}

export const MAX_SYSTEMS = 10;

export const DEFAULT_SETTINGS: PlannerSettings = {
  resetDays: 3,
  selling: "instant",
  sellerId: null,
  inputs: "bought",
  lowsecRate: 1_500,
  lowsecTax: 0.1,
  highsecOwnerTax: 0.1,
  maxJumps: 6,
  shareCap: 0.05,
  characterIds: null,
  systemIds: [],
  factoryPlanetTypeId: BARREN,
};

function numberIn(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && value >= min && value <= max ? value : fallback;
}

function isId(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/** Reads stored settings field by field; anything invalid becomes that field's default. */
export function parseSettings(raw: unknown): PlannerSettings {
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const jumps = numberIn(r.maxJumps, 1, MAX_SEARCH_JUMPS, d.maxJumps);
  return {
    resetDays: numberIn(r.resetDays, 1, 14, d.resetDays),
    selling: r.selling === "instant" || r.selling === "orders" ? r.selling : d.selling,
    sellerId: isId(r.sellerId) ? r.sellerId : d.sellerId,
    inputs: r.inputs === "bought" || r.inputs === "own" ? r.inputs : d.inputs,
    lowsecRate: numberIn(r.lowsecRate, 1, 100_000, d.lowsecRate),
    lowsecTax: numberIn(r.lowsecTax, 0, 1, d.lowsecTax),
    highsecOwnerTax: numberIn(r.highsecOwnerTax, 0, 1, d.highsecOwnerTax),
    maxJumps: Number.isInteger(jumps) ? jumps : d.maxJumps,
    shareCap: numberIn(r.shareCap, 0.001, 1, d.shareCap),
    characterIds:
      Array.isArray(r.characterIds) && r.characterIds.every(isId)
        ? [...r.characterIds]
        : d.characterIds,
    systemIds: Array.isArray(r.systemIds)
      ? [...new Set(r.systemIds.filter(isId))].slice(0, MAX_SYSTEMS)
      : [],
    factoryPlanetTypeId: isId(r.factoryPlanetTypeId) ? r.factoryPlanetTypeId : d.factoryPlanetTypeId,
  };
}
