// The owner's in-game readings: what a write may hold, and what the planner takes from them. Pure and client-safe.
import type { PiObservations, ResourceObservation } from "../types.js";
import { programFactor } from "./fees.js";
import { LOWSEC_NPC_TAX, MAX_HEADS_PER_ECU, MAX_PROGRAM_HOURS, MIN_PROGRAM_HOURS } from "./rules.js";

/** Per head per hour at a 3-day program: unitsPerHour / heads / programFactor(programHours / 24). */
export function rateAtReference(o: Pick<ResourceObservation, "unitsPerHour" | "heads" | "programHours">): number {
  return o.unitsPerHour / o.heads / programFactor(o.programHours / 24);
}

export type ObservationWrite =
  | { kind: "planet"; planetId: number; value: { customsTax: number; npcOffice: boolean } | null }
  | { kind: "resource"; planetId: number; typeId: number; value: { unitsPerHour: number; heads: number; programHours: number } | null };

/** The largest id the tables' `int` columns hold. */
const MAX_ID = 2_147_483_647;
/** Far above any real extractor, low enough that the planner's sums stay finite. */
const MAX_UNITS_PER_HOUR = 1e9;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0 && (v as number) <= MAX_ID;
const isWithin = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

function planetValue(v: Record<string, unknown>): { customsTax: number; npcOffice: boolean } | null {
  const { customsTax, npcOffice } = v;
  if (typeof npcOffice !== "boolean") return null;
  if (npcOffice) return { customsTax: LOWSEC_NPC_TAX, npcOffice };
  return isWithin(customsTax, 0, 1) ? { customsTax, npcOffice } : null;
}

function resourceValue(v: Record<string, unknown>): { unitsPerHour: number; heads: number; programHours: number } | null {
  const { unitsPerHour, heads, programHours } = v;
  if (!isWithin(unitsPerHour, 0, MAX_UNITS_PER_HOUR) || unitsPerHour === 0) return null;
  if (!isWithin(heads, 1, MAX_HEADS_PER_ECU) || !Number.isInteger(heads)) return null;
  return isWithin(programHours, MIN_PROGRAM_HOURS, MAX_PROGRAM_HOURS) ? { unitsPerHour, heads, programHours } : null;
}

/** Null for anything malformed or out of the table's ranges. `value: null` clears. An NPC office
 *  stores `customsTax` as LOWSEC_NPC_TAX whatever was sent. */
export function parseObservationWrite(body: unknown): ObservationWrite | null {
  if (!isObject(body)) return null;
  const { kind, planetId, typeId, value } = body;
  if (!isId(planetId) || (value !== null && !isObject(value))) return null;

  if (kind === "planet") {
    if (value === null) return { kind, planetId, value };
    const parsed = planetValue(value);
    return parsed && { kind, planetId, value: parsed };
  }
  if (kind === "resource" && isId(typeId)) {
    if (value === null) return { kind, planetId, typeId, value };
    const parsed = resourceValue(value);
    return parsed && { kind, planetId, typeId, value: parsed };
  }
  return null;
}

export interface ObservationIndex { tax: ReadonlyMap<number, number>; /** key `${planetId}:${typeId}` → rate at a 3-day program */ rate: ReadonlyMap<string, number> }

export function indexObservations(o: PiObservations): ObservationIndex {
  return {
    tax: new Map(o.planets.map((p) => [p.planetId, p.customsTax])),
    rate: new Map(o.resources.map((r) => [`${r.planetId}:${r.typeId}`, rateAtReference(r)])),
  };
}

/** `stored` with the colonies' own readings, each in the place of a typed one for its planet and resource. */
export function withColonyReadings(stored: PiObservations, readings: ResourceObservation[]): PiObservations {
  const keyOf = (r: ResourceObservation) => `${r.planetId}:${r.typeId}`;
  const measured = new Set(readings.map(keyOf));
  return { ...stored, resources: [...stored.resources.filter((r) => !measured.has(keyOf(r))), ...readings] };
}
