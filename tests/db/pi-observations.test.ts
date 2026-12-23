import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import type { Pool } from "pg";
import { resetDb, resetSde } from "./helpers.js";
import { NextRequest } from "next/server";
import { PUT } from "../../src/app/api/pi/observations/route.js";
import { closePool } from "../../src/lib/db/client.js";
import { getObservations, observationTargetExists, writeObservation } from "../../src/lib/db/pi-observations.js";
import { loadPiObservations } from "../../src/lib/pages/pi.js";
import type { ObservationWrite } from "../../src/lib/pi/planner/observations.js";

let pool: Pool;

beforeAll(async () => { pool = await resetDb(); }, 120_000);
beforeEach(async () => {
  await resetSde(pool);
  await pool.query("TRUNCATE pi_planet_observations, pi_resource_observations");
});
afterAll(closePool);

const tax = (customsTax: number | null, planetId = 1): ObservationWrite =>
  ({ kind: "planet", planetId, value: customsTax === null ? null : { customsTax, npcOffice: false } });
const reading = (unitsPerHour: number | null, planetId = 1, typeId = 2268): ObservationWrite => ({
  kind: "resource", planetId, typeId,
  value: unitsPerHour === null ? null : { unitsPerHour, heads: 5, programHours: 24 },
});

describe("stored observations", () => {
  it("starts empty", async () => {
    expect(await getObservations()).toEqual({ planets: [], resources: [] });
  });

  it("writes and reads both kinds", async () => {
    await writeObservation(tax(0.05));
    await writeObservation(reading(17_570.5));
    const expected = {
      planets: [{ planetId: 1, customsTax: 0.05, npcOffice: false }],
      resources: [{ planetId: 1, typeId: 2268, unitsPerHour: 17_570.5, heads: 5, programHours: 24 }],
    };
    expect(await getObservations()).toEqual(expected);
    expect(await loadPiObservations()).toEqual(expected);
  });

  it("replaces on a second write", async () => {
    await writeObservation(tax(0.05));
    await writeObservation({ kind: "planet", planetId: 1, value: { customsTax: 0.17, npcOffice: true } });
    await writeObservation(reading(100));
    await writeObservation({ kind: "resource", planetId: 1, typeId: 2268, value: { unitsPerHour: 200, heads: 2, programHours: 336 } });
    expect(await getObservations()).toEqual({
      planets: [{ planetId: 1, customsTax: 0.17, npcOffice: true }],
      resources: [{ planetId: 1, typeId: 2268, unitsPerHour: 200, heads: 2, programHours: 336 }],
    });
  });

  it("deletes only the row named when the value is null", async () => {
    await writeObservation(tax(0.05));
    await writeObservation(tax(0.1, 2));
    await writeObservation(reading(100));
    await writeObservation(reading(200, 1, 2267));
    await writeObservation(tax(null));
    await writeObservation(reading(null));
    const stored = await getObservations();
    expect(stored.planets.map((p) => p.planetId)).toEqual([2]);
    expect(stored.resources.map((r) => r.typeId)).toEqual([2267]);
    await writeObservation(tax(null));
  });
});

describe("rewriting and clearing", () => {
  it("moves updated_at on a second write", async () => {
    for (const [write, table] of [[tax(0.05), "pi_planet_observations"], [reading(100), "pi_resource_observations"]] as const) {
      await writeObservation(write);
      await pool.query(`UPDATE ${table} SET updated_at = '2000-01-01'`);
      await writeObservation(write);
      const { rows } = await pool.query(`SELECT updated_at > '2001-01-01' AS moved FROM ${table}`);
      expect(rows).toEqual([{ moved: true }]);
    }
  });

  it("clears a row through the endpoint after its planet has left the game data", async () => {
    await writeObservation(tax(0.05, 99));
    await writeObservation(reading(100, 99));
    for (const body of [tax(null, 99), reading(null, 99)]) {
      const res = await PUT(new NextRequest("https://eve.example.com/api/pi/observations", { method: "PUT", body: JSON.stringify(body) }));
      expect(res.status).toBe(200);
    }
    expect(await getObservations()).toEqual({ planets: [], resources: [] });
  });
});

describe("observationTargetExists", () => {
  beforeEach(async () => {
    // Planet 1 is of type 2016; the extractor for resource 2268 builds on 2016, the one for 2267 on 13.
    await pool.query("INSERT INTO sde_planets (id, solar_system_id, type_id, celestial_index) VALUES (1, 10, 2016, 1)");
    await pool.query("INSERT INTO sde_types (id, group_id, name, published) VALUES (901, 1026, 'A', true), (902, 1026, 'B', true)");
    await pool.query(
      `INSERT INTO sde_type_attributes (type_id, attribute_id, value)
       VALUES (901, 709, 2268), (901, 1632, 2016), (902, 709, 2267), (902, 1632, 13)`);
  });

  it("knows the planets there are", async () => {
    expect(await observationTargetExists(tax(0.05))).toBe(true);
    expect(await observationTargetExists(tax(0.05, 99))).toBe(false);
  });

  it("knows which raw resources the planet's type yields", async () => {
    expect(await observationTargetExists(reading(100))).toBe(true);
    expect(await observationTargetExists(reading(100, 1, 2267))).toBe(false);
    expect(await observationTargetExists(reading(100, 99))).toBe(false);
  });
});
