import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import type { Pool } from "pg";
import { resetDb, resetSde } from "./helpers.js";
import { closePool } from "../../src/lib/db/client.js";
import { getPlanetRows, getStargateEdges, getSystemRows } from "../../src/lib/db/pi.js";

let pool: Pool;

beforeAll(async () => { pool = await resetDb(); }, 120_000);
beforeEach(async () => { await resetSde(pool); });
afterAll(closePool);

describe("the planner's map queries", () => {
  it("reads every stargate as an origin and destination pair", async () => {
    await pool.query("INSERT INTO sde_stargates (id, solar_system_id, destination_system_id) VALUES (1, 10, 20), (2, 20, 10)");
    expect((await getStargateEdges()).sort((a, b) => a[0] - b[0])).toEqual([[10, 20], [20, 10]]);
  });

  it("reads only the systems asked for", async () => {
    await pool.query("INSERT INTO sde_solar_systems (id, name, security_status) VALUES (10, 'Ten', 0.45), (20, 'Twenty', 0.9)");
    expect(await getSystemRows([10, 99])).toEqual([{ id: 10, name: "Ten", security: 0.45 }]);
    expect(await getSystemRows([])).toEqual([]);
  });

  it("reads the planets of the systems asked for, by system and celestial index", async () => {
    await pool.query(
      `INSERT INTO sde_planets (id, solar_system_id, type_id, celestial_index)
       VALUES (1, 10, 11, 2), (2, 10, 12, 1), (3, 20, 11, 1), (4, 30, 11, 1)`);
    expect(await getPlanetRows([20, 10])).toEqual([
      { id: 2, systemId: 10, typeId: 12, index: 1 },
      { id: 1, systemId: 10, typeId: 11, index: 2 },
      { id: 3, systemId: 20, typeId: 11, index: 1 },
    ]);
  });
});
