import { getPool } from "./client.js";
import { EXTRACTOR_GROUP_ID, HARVESTER_TYPE_ATTRIBUTE, PLANET_RESTRICTION_ATTRIBUTE } from "./pi.js";
import type { ObservationWrite } from "../pi/planner/observations.js";
import type { PiObservations, PlanetObservation, ResourceObservation } from "../pi/types.js";

export async function getObservations(): Promise<PiObservations> {
  const [planets, resources] = await Promise.all([
    getPool().query<PlanetObservation>(
      `SELECT planet_id AS "planetId", customs_tax AS "customsTax", npc_office AS "npcOffice"
       FROM pi_planet_observations ORDER BY planet_id`),
    getPool().query<ResourceObservation>(
      `SELECT planet_id AS "planetId", type_id AS "typeId", units_per_hour AS "unitsPerHour", heads,
         program_hours AS "programHours"
       FROM pi_resource_observations ORDER BY planet_id, type_id`),
  ]);
  return { planets: planets.rows, resources: resources.rows };
}

/** Upsert, or delete when the value is null. */
export async function writeObservation(w: ObservationWrite): Promise<void> {
  const pool = getPool();
  if (w.kind === "planet") {
    if (w.value === null) {
      await pool.query("DELETE FROM pi_planet_observations WHERE planet_id = $1", [w.planetId]);
      return;
    }
    await pool.query(
      `INSERT INTO pi_planet_observations (planet_id, customs_tax, npc_office) VALUES ($1, $2, $3)
       ON CONFLICT (planet_id) DO UPDATE
       SET customs_tax = EXCLUDED.customs_tax, npc_office = EXCLUDED.npc_office, updated_at = now()`,
      [w.planetId, w.value.customsTax, w.value.npcOffice]);
    return;
  }
  if (w.value === null) {
    await pool.query("DELETE FROM pi_resource_observations WHERE planet_id = $1 AND type_id = $2", [w.planetId, w.typeId]);
    return;
  }
  await pool.query(
    `INSERT INTO pi_resource_observations (planet_id, type_id, units_per_hour, heads, program_hours)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (planet_id, type_id) DO UPDATE
     SET units_per_hour = EXCLUDED.units_per_hour, heads = EXCLUDED.heads,
         program_hours = EXCLUDED.program_hours, updated_at = now()`,
    [w.planetId, w.typeId, w.value.unitsPerHour, w.value.heads, w.value.programHours]);
}

/** True when the planet exists, and for a resource write the planet's type yields that raw resource.
 *  Asked only of a write with a value: clearing needs no target. */
export async function observationTargetExists(w: ObservationWrite): Promise<boolean> {
  if (w.kind === "planet") {
    const { rowCount } = await getPool().query("SELECT 1 FROM sde_planets WHERE id = $1", [w.planetId]);
    return rowCount! > 0;
  }
  // A planet type yields what an extractor restricted to it harvests, as getPiExtractorRows reads it.
  const { rowCount } = await getPool().query(
    `SELECT 1 FROM sde_planets planet
     JOIN sde_type_attributes p ON p.attribute_id = $5 AND p.value::int = planet.type_id
     JOIN sde_type_attributes r ON r.type_id = p.type_id AND r.attribute_id = $4 AND r.value::int = $2
     JOIN sde_types e ON e.id = p.type_id AND e.group_id = $3 AND e.published
     WHERE planet.id = $1
     LIMIT 1`,
    [w.planetId, w.typeId, EXTRACTOR_GROUP_ID, HARVESTER_TYPE_ATTRIBUTE, PLANET_RESTRICTION_ATTRIBUTE]);
  return rowCount! > 0;
}
