import { describe, it, expect, beforeEach, afterAll } from "vitest";
import type { Pool } from "pg";
import { resetDb } from "./helpers.js";
import { closePool } from "../../src/lib/db/client.js";
import { clearPlannerSettings, getPlannerSettings, savePlannerSettings } from "../../src/lib/db/pi-settings.js";
import { DEFAULT_SETTINGS } from "../../src/lib/pi/planner/settings.js";

let pool: Pool;
beforeEach(async () => { pool = await resetDb(); }, 60_000);
afterAll(closePool);

describe("the planner's settings", () => {
  it("has no settings until some are saved, and none after a clear", async () => {
    expect(await getPlannerSettings()).toBeNull();
    await savePlannerSettings({ ...DEFAULT_SETTINGS, resetDays: 7, characterIds: [90000001] });
    await savePlannerSettings({ ...DEFAULT_SETTINGS, resetDays: 5 });
    expect(await getPlannerSettings()).toEqual({ ...DEFAULT_SETTINGS, resetDays: 5 });
    await clearPlannerSettings();
    expect(await getPlannerSettings()).toBeNull();
  });

  it("reads a row an older version wrote field by field", async () => {
    await pool.query(`INSERT INTO pi_planner_settings (settings) VALUES ('{"resetDays":99,"selling":"orders"}')`);
    expect(await getPlannerSettings()).toEqual({ ...DEFAULT_SETTINGS, selling: "orders" });
  });
});

// The live deploy starts the new app before it applies the schema. `resetDb` brings the table back.
describe("the planner's settings without their table", () => {
  it("reads as none saved, while a write still fails", async () => {
    await pool.query("DROP TABLE pi_planner_settings");
    expect(await getPlannerSettings()).toBeNull();
    await expect(savePlannerSettings(DEFAULT_SETTINGS)).rejects.toMatchObject({ code: "42P01" });
    await expect(clearPlannerSettings()).rejects.toMatchObject({ code: "42P01" });
  });

  it("still throws every other error", async () => {
    await pool.query("DROP TABLE pi_planner_settings");
    await pool.query("CREATE TABLE pi_planner_settings (other integer)");
    try {
      await expect(getPlannerSettings()).rejects.toMatchObject({ code: "42703" });
    } finally {
      await pool.query("DROP TABLE pi_planner_settings");
    }
  });
});
