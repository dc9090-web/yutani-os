// The planner's extraction readings, taken from what the colonies' programs pay out. Pure and client-safe.
import { MAX_PROGRAM_HOURS, MIN_PROGRAM_HOURS } from "../planner/rules.js";
import type { ResourceObservation } from "../types.js";
import { programOf, programRate } from "./program.js";
import type { Colony } from "./types.js";

type Reading = ResourceObservation & { installMs: number };

/**
 * One reading per planet and resource. A character's extractors on it are summed; of two characters,
 * the later install wins. Expired programs count: they are the last real measurement.
 */
export function colonyReadings(colonies: Colony[]): ResourceObservation[] {
  /** By planet and resource, then by character. */
  const found = new Map<string, Map<number, Reading>>();
  for (const { planetId, characterId, characterName, extractors } of colonies) {
    for (const e of extractors) {
      const p = programOf(e);
      if (!p || p.heads < 1) continue;
      const rate = programRate(p);
      if (rate <= 0) continue;

      const key = `${planetId}:${p.productTypeId}`;
      const byCharacter = found.get(key) ?? new Map<number, Reading>();
      found.set(key, byCharacter);
      const sum = byCharacter.get(characterId) ?? {
        planetId, typeId: p.productTypeId, unitsPerHour: 0, heads: 0, programHours: MIN_PROGRAM_HOURS,
        colony: { characterName }, installMs: p.installMs,
      };
      const hours = Math.min((p.expiryMs - p.installMs) / 3_600_000, MAX_PROGRAM_HOURS);
      byCharacter.set(characterId, {
        ...sum,
        unitsPerHour: sum.unitsPerHour + rate,
        heads: sum.heads + p.heads,
        programHours: Math.max(sum.programHours, hours),
        installMs: Math.max(sum.installMs, p.installMs),
      });
    }
  }

  return [...found.values()]
    .map((byCharacter) => {
      const { installMs: _, ...reading } = [...byCharacter.values()].reduce((a, b) => (b.installMs > a.installMs ? b : a));
      return reading;
    })
    .sort((a, b) => a.planetId - b.planetId || a.typeId - b.typeId);
}
