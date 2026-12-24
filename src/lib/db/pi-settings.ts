import { parseSettings, type PlannerSettings } from "../pi/planner/settings.js";
import { getPool } from "./client.js";

/** The stored settings through parseSettings; null when there is no row. */
export async function getPlannerSettings(): Promise<PlannerSettings | null> {
  const { rows } = await getPool().query<{ settings: unknown }>("SELECT settings FROM pi_planner_settings");
  return rows[0] === undefined ? null : parseSettings(rows[0].settings);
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
