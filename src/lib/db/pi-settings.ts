import { parseSettings, type PlannerSettings } from "../pi/planner/settings.js";
import { getPool } from "./client.js";

/** Postgres: undefined_table. */
const NO_TABLE = "42P01";

/**
 * The stored settings through parseSettings; null when there is no row. A missing table reads the same:
 * a deploy starts the new app before it applies the schema, and phone sync must outlive a failure there.
 */
export async function getPlannerSettings(): Promise<PlannerSettings | null> {
  try {
    const { rows } = await getPool().query<{ settings: unknown }>("SELECT settings FROM pi_planner_settings");
    return rows[0] === undefined ? null : parseSettings(rows[0].settings);
  } catch (error) {
    if ((error as { code?: unknown }).code === NO_TABLE) return null;
    throw error;
  }
}

export async function savePlannerSettings(settings: PlannerSettings): Promise<void> {
  await getPool().query(
    `INSERT INTO pi_planner_settings (settings) VALUES ($1)
     ON CONFLICT (id) DO UPDATE SET settings = EXCLUDED.settings, updated_at = now()`,
    [JSON.stringify(settings)],
  );
}

export async function clearPlannerSettings(): Promise<void> {
  await getPool().query("DELETE FROM pi_planner_settings");
}
