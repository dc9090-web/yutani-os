import type { Pool } from "pg";
import { PLANETS_SCOPE } from "../../../src/lib/auth/sso.js";
import { replaceColonies, type ColonyPinRow, type ColonyWrite } from "../../../src/lib/db/pi-colonies.js";
import { ALT, MAIN } from "./fixture-data.js";

/** The PI part of the invented account: a few planets, three colonies, the prices they are valued at. */

const PERIMETER = 30000144;
const TAMA = 30002813;
const TAMA_IV = 40178000, TAMA_II = 40178001, PERIMETER_I = 49000001;
const BARREN = 2016, GAS = 13;
const COMMAND = 2524, BASIC = 2473, ADVANCED = 2474, STORAGE = 2541, LAUNCHPAD = 2544, ECU = 2848;
const AQUEOUS = 2268, IONIC = 2309, ELECTROLYTES = 2390, WATER = 3645;
const MAKES_WATER = 121, MAKES_COOLANT = 66;
const CHECKED_AT = "2026-03-14T11:40:00Z";

let pinId = 0;
const pin = (typeId: number, over: Partial<ColonyPinRow> = {}): ColonyPinRow => ({
  pinId: ++pinId, typeId, schematicId: null, productTypeId: null, qtyPerCycle: null, cycleSeconds: null,
  heads: null, installTime: null, expiryTime: null, lastCycleStart: null, contents: [], ...over,
});

/** A three-day program of two-hour cycles. */
const program = (productTypeId: number, installed: string): ColonyPinRow => pin(ECU, {
  productTypeId, qtyPerCycle: 1200, cycleSeconds: 7200, heads: 5,
  installTime: new Date(installed), expiryTime: new Date(Date.parse(installed) + 72 * 3_600_000),
});

const colony = (planetId: number, solarSystemId: number, planetType: string, upgradeLevel: number, lastUpdate: string,
  pins: ColonyPinRow[]): ColonyWrite => ({ planetId, solarSystemId, planetType, upgradeLevel, lastUpdate: new Date(lastUpdate), pins });

export async function seedPi(pool: Pool): Promise<void> {
  pinId = 0;
  await pool.query("INSERT INTO sde_solar_systems (id, name, security_status) VALUES ($1, 'Tama', 0.3)", [TAMA]);
  await pool.query(
    "INSERT INTO sde_stargates (id, solar_system_id, destination_system_id) VALUES (99000001, $1, $2), (99000002, $2, $1)", [PERIMETER, TAMA]);
  await pool.query(
    `INSERT INTO sde_planets (id, solar_system_id, type_id, celestial_index) VALUES
       ($1, $4, $6, 4), ($2, $4, $7, 2), ($3, $5, $6, 1)`,
    [TAMA_IV, TAMA_II, PERIMETER_I, TAMA, PERIMETER, BARREN, GAS]);
  // The mini SDE has no colony buildings. Command centers are unpublished, as in the game data.
  for (const [id, group] of [[COMMAND, 1027], [BASIC, 1028], [ADVANCED, 1028], [STORAGE, 1029], [LAUNCHPAD, 1030], [ECU, 1063]]) {
    await pool.query("INSERT INTO sde_types (id, group_id, name, published) VALUES ($1, $2, $3, $4)",
      [id, group, `Building ${id}`, id !== COMMAND]);
  }

  // Superconductors are left unpriced on purpose.
  await pool.query(
    `INSERT INTO market_prices (type_id, jita_sell_min, jita_buy_max, jita_sell_percentile, jita_buy_percentile,
       jita_sell_volume, jita_sell_orders, jita_buy_volume, jita_buy_orders, jita_updated_at) VALUES
       (2268, 5.2, 4.1, 5.3, 4, 90000000, 30, 40000000, 12, '2026-03-14T11:00:00Z'),
       (2309, 5.1, 4, 5.2, 3.9, 80000000, 25, 30000000, 10, '2026-03-14T11:30:00Z'),
       (2389, 470, 420, 475, 415, 1000000, 40, 700000, 20, '2026-03-14T11:30:00Z'),
       (2390, 460, 410, 465, 405, 1100000, 41, 800000, 22, '2026-03-14T11:30:00Z'),
       (3645, 450, 400, 455, 395, 1200000, 48, 850000, 1, '2026-03-14T11:30:00Z'),
       (9832, 11700, 10900, 11800, 10800, 500000, 42, 250000, 17, '2026-03-14T11:30:00Z')`);

  // Interplanetary Consolidation, Command Center Upgrades, Customs Code Expertise, Accounting, Broker Relations.
  await pool.query(
    `INSERT INTO character_skills (character_id, skill_id, trained_level, active_level, skillpoints)
     SELECT id, skill, level, level, 0
     FROM (VALUES ($1::bigint, 2495, 4), ($1, 2505, 4), ($1, 33467, 3), ($1, 16622, 4), ($1, 3446, 4),
                  ($2::bigint, 2495, 2), ($2, 2505, 3)) AS s(id, skill, level)`, [MAIN, ALT]);
  await pool.query("UPDATE characters SET scopes = $1 WHERE id = ANY($2::bigint[])", [[PLANETS_SCOPE], [MAIN, ALT]]);

  await replaceColonies(MAIN, [
    colony(TAMA_IV, TAMA, "barren", 4, "2026-03-12T08:00:00Z", [
      pin(COMMAND), program(AQUEOUS, "2026-03-12T08:00:00Z"),
      pin(BASIC, { schematicId: MAKES_WATER }), pin(BASIC, { schematicId: MAKES_WATER }),
    ]),
    colony(TAMA_II, TAMA, "gas", 4, "2026-03-10T09:00:00Z", [pin(COMMAND), program(IONIC, "2026-03-10T09:00:00Z")]),
  ]);
  await replaceColonies(ALT, [
    colony(PERIMETER_I, PERIMETER, "barren", 3, "2026-03-14T06:00:00Z", [
      pin(COMMAND), pin(ADVANCED, { schematicId: MAKES_COOLANT }), pin(ADVANCED, { schematicId: MAKES_COOLANT }),
      pin(LAUNCHPAD, { contents: [{ typeId: WATER, amount: 1920 }, { typeId: ELECTROLYTES, amount: 3840 }] }),
    ]),
  ]);
  // The write stamps the check with the real time.
  await pool.query("UPDATE pi_colony_checks SET checked_at = $1", [CHECKED_AT]);

  // The planner: the settings saved on the site, and two readings typed in. Water's raw is not one the
  // colony on Tama II extracts: a colony's own reading would replace the typed one.
  await pool.query(`INSERT INTO pi_planner_settings (settings) VALUES ('{"characterIds":[9000001]}')`);
  await pool.query("INSERT INTO pi_planet_observations (planet_id, customs_tax, npc_office) VALUES ($1, 0.05, false)", [TAMA_IV]);
  await pool.query(
    "INSERT INTO pi_resource_observations (planet_id, type_id, units_per_hour, heads, program_hours) VALUES ($1, $2, 28000, 10, 72)",
    [TAMA_II, AQUEOUS]);
}
