import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import type { Pool } from "pg";
import { resetDb, resetSde } from "../db/helpers.js";
import { closePool } from "../../src/lib/db/client.js";
import { importSde } from "../../src/lib/sde/import.js";
import { FIXTURE_ZIP } from "../sde/fixture.js";
import { loadPiMarket, loadPlannerSystems } from "../../src/lib/pages/pi.js";
import { JITA_SYSTEM_ID } from "../../src/lib/pi/planner/map.js";

const HIGH = 1;
const EDGE_HIGH = 2; // 0.5
const EDGE_LOW = 3; // 0.45 rounds to 0.5 in the client, so this one is 0.44
const LOW_B = 4;
const LOW_A = 5;
const NULLSEC = 6;
const ROUNDS_UP = 7; // 0.45, high-sec by secClass
const BEHIND = 8;
const FAR = 100; // first of a chain

let pool: Pool;
let planetType: number;

beforeAll(async () => {
  pool = await resetDb();
  await resetSde(pool);
  await importSde(FIXTURE_ZIP, pool);
  planetType = (await loadPiMarket()).planetTypes[0]!.typeId;
}, 120_000);
beforeEach(async () => { await pool.query("TRUNCATE sde_solar_systems, sde_stargates, sde_planets"); });
afterAll(closePool);

async function system(id: number, name: string, security: number): Promise<void> {
  await pool.query("INSERT INTO sde_solar_systems (id, name, security_status) VALUES ($1, $2, $3)", [id, name, security]);
}

let gateId = 0;
async function gate(from: number, to: number): Promise<void> {
  await pool.query(
    "INSERT INTO sde_stargates (id, solar_system_id, destination_system_id) VALUES ($1, $2, $3)",
    [++gateId, from, to]);
}

async function planet(id: number, systemId: number, typeId: number, index: number): Promise<void> {
  await pool.query(
    "INSERT INTO sde_planets (id, solar_system_id, type_id, celestial_index) VALUES ($1, $2, $3, $4)",
    [id, systemId, typeId, index]);
}

describe("loadPiMarket's buildings", () => {
  const BARREN = 2016, GAS = 13, ICE = 12;

  async function building(id: number, groupId: number, name: string, planetTypeId: number): Promise<void> {
    await pool.query("INSERT INTO sde_types (id, group_id, name, published) VALUES ($1, $2, $3, true)", [id, groupId, name]);
    await pool.query("INSERT INTO sde_type_attributes (type_id, attribute_id, value) VALUES ($1, 1632, $2)", [id, planetTypeId]);
  }

  it("maps each planet type to its buildings, and leaves out one that lacks more than the high-tech plant", async () => {
    // Made-up type ids, clear of the fixture's own.
    await building(900_001, 1063, "Barren Extractor Control Unit", BARREN);
    await building(900_002, 1028, "Barren Basic Industry Facility", BARREN);
    await building(900_003, 1028, "Barren Advanced Industry Facility", BARREN);
    await building(900_004, 1028, "Barren High-Tech Production Plant", BARREN);
    await building(900_005, 1029, "Barren Storage Facility", BARREN);
    await building(900_006, 1030, "Barren Launchpad", BARREN);
    await building(900_011, 1063, "Gas Extractor Control Unit", GAS);
    await building(900_012, 1028, "Gas Basic Industry Facility", GAS);
    await building(900_013, 1028, "Gas Advanced Industry Facility", GAS);
    await building(900_015, 1029, "Gas Storage Facility", GAS);
    await building(900_016, 1030, "Gas Launchpad", GAS);
    await building(900_026, 1030, "Ice Launchpad", ICE);

    expect((await loadPiMarket()).buildings).toEqual({
      [BARREN]: { ecu: 900_001, basic: 900_002, advanced: 900_003, hightech: 900_004, storage: 900_005, launchpad: 900_006 },
      [GAS]: { ecu: 900_011, basic: 900_012, advanced: 900_013, hightech: null, storage: 900_015, launchpad: 900_016 },
    });
  });
});

describe("loadPlannerSystems", () => {
  beforeEach(async () => {
    await system(JITA_SYSTEM_ID, "Jita", 0.95);
    await system(HIGH, "Highsec", 0.9);
    await system(EDGE_HIGH, "Half", 0.5);
    await system(EDGE_LOW, "Under", 0.44);
    await system(LOW_B, "Beta", 0.3);
    await system(LOW_A, "Alpha", 0.3);
    await system(NULLSEC, "Null", -0.2);
    await system(ROUNDS_UP, "Rounds", 0.45);
    await system(BEHIND, "Behind", 0.3);
  });

  it("returns only low-sec systems, nearest first then by name, with their route figures", async () => {
    await gate(JITA_SYSTEM_ID, HIGH);
    await gate(HIGH, EDGE_HIGH);
    await gate(EDGE_HIGH, EDGE_LOW);
    await gate(EDGE_LOW, LOW_B);
    await gate(EDGE_LOW, LOW_A);
    await gate(EDGE_LOW, NULLSEC);
    await gate(EDGE_HIGH, ROUNDS_UP);
    await gate(ROUNDS_UP, BEHIND);

    expect(await loadPlannerSystems()).toEqual([
      { id: EDGE_LOW, name: "Under", security: 0.44, jumps: 3, lowsecJumps: 1, planets: [] },
      { id: LOW_A, name: "Alpha", security: 0.3, jumps: 4, lowsecJumps: 2, planets: [] },
      // Through the 0.45 system, which is neither listed nor counted as a low-sec jump.
      { id: BEHIND, name: "Behind", security: 0.3, jumps: 4, lowsecJumps: 1, planets: [] },
      { id: LOW_B, name: "Beta", security: 0.3, jumps: 4, lowsecJumps: 2, planets: [] },
    ]);
  });

  it("lists PI planets in celestial order and leaves other planet types out", async () => {
    await gate(JITA_SYSTEM_ID, EDGE_LOW);
    await planet(1, EDGE_LOW, planetType, 3);
    await planet(2, EDGE_LOW, 30889, 2); // a shattered planet: nothing to extract
    await planet(3, EDGE_LOW, planetType, 1);

    expect((await loadPlannerSystems())[0]!.planets).toEqual([
      { id: 3, typeId: planetType, index: 1 },
      { id: 1, typeId: planetType, index: 3 },
    ]);
  });

  it("searches 12 jumps and no further", async () => {
    let from = JITA_SYSTEM_ID;
    for (let jump = 1; jump <= 13; jump++) {
      await system(FAR + jump, `Far ${jump}`, 0.2);
      await gate(from, FAR + jump);
      from = FAR + jump;
    }
    const systems = await loadPlannerSystems();
    expect(systems.map((s) => s.jumps)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("is empty when there are no stargates", async () => {
    await planet(1, EDGE_LOW, planetType, 1);
    expect(await loadPlannerSystems()).toEqual([]);
  });
});
