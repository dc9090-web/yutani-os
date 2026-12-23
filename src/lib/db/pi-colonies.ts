import { getPool } from "./client.js";

export interface ColonyPinRow {
  pinId: number; typeId: number;
  schematicId: number | null; productTypeId: number | null;
  qtyPerCycle: number | null; cycleSeconds: number | null; heads: number | null;
  installTime: Date | null; expiryTime: Date | null; lastCycleStart: Date | null;
  contents: { typeId: number; amount: number }[];
}
export interface ColonyRow {
  characterId: number; planetId: number; solarSystemId: number; planetType: string;
  upgradeLevel: number; lastUpdate: Date; pins: ColonyPinRow[];
}
export type ColonyWrite = Omit<ColonyRow, "characterId">;

/** Replaces every colony and pin of the character in one transaction and stamps the check. Returns rows written. */
export async function replaceColonies(characterId: number, colonies: ColonyWrite[]): Promise<number> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    // The pins go with their colonies.
    await client.query("DELETE FROM pi_colonies WHERE character_id = $1", [characterId]);
    let rows = 0;
    // Six colonies of a few dozen buildings at most — insert them one by one.
    for (const c of colonies) {
      await client.query(
        `INSERT INTO pi_colonies (character_id, planet_id, solar_system_id, planet_type, upgrade_level, last_update)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [characterId, c.planetId, c.solarSystemId, c.planetType, c.upgradeLevel, c.lastUpdate]);
      for (const p of c.pins) {
        await client.query(
          `INSERT INTO pi_colony_pins (character_id, planet_id, pin_id, type_id, schematic_id, product_type_id,
             qty_per_cycle, cycle_seconds, heads, install_time, expiry_time, last_cycle_start, contents)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb)`,
          [characterId, c.planetId, p.pinId, p.typeId, p.schematicId, p.productTypeId, p.qtyPerCycle,
           p.cycleSeconds, p.heads, p.installTime, p.expiryTime, p.lastCycleStart, JSON.stringify(p.contents)]);
      }
      rows += 1 + c.pins.length;
    }
    await client.query(
      `INSERT INTO pi_colony_checks (character_id, checked_at) VALUES ($1, now())
       ON CONFLICT (character_id) DO UPDATE SET checked_at = now()`,
      [characterId]);
    await client.query("COMMIT");
    return rows;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

/** Every stored colony with its pins, by character id, then planet id; pins by pin id. */
export async function getColonies(): Promise<ColonyRow[]> {
  const pool = getPool();
  const { rows: colonies } = await pool.query<Omit<ColonyRow, "characterId" | "pins"> & { characterId: string }>(
    `SELECT character_id AS "characterId", planet_id AS "planetId", solar_system_id AS "solarSystemId",
            planet_type AS "planetType", upgrade_level AS "upgradeLevel", last_update AS "lastUpdate"
     FROM pi_colonies ORDER BY character_id, planet_id`);
  const { rows: pins } = await pool.query<Omit<ColonyPinRow, "pinId"> & { characterId: string; planetId: number; pinId: string }>(
    `SELECT character_id AS "characterId", planet_id AS "planetId", pin_id AS "pinId", type_id AS "typeId",
            schematic_id AS "schematicId", product_type_id AS "productTypeId", qty_per_cycle AS "qtyPerCycle",
            cycle_seconds AS "cycleSeconds", heads, install_time AS "installTime", expiry_time AS "expiryTime",
            last_cycle_start AS "lastCycleStart", contents
     FROM pi_colony_pins ORDER BY pin_id`);

  const byColony = new Map<string, ColonyPinRow[]>();
  for (const { characterId, planetId, pinId, ...pin } of pins) {
    const key = `${characterId}:${planetId}`;
    const list = byColony.get(key) ?? [];
    list.push({ ...pin, pinId: Number(pinId) });
    byColony.set(key, list);
  }
  return colonies.map((c) => ({
    ...c,
    characterId: Number(c.characterId),
    pins: byColony.get(`${c.characterId}:${c.planetId}`) ?? [],
  }));
}

/** character id → when the job last read their colonies. */
export async function getColonyChecks(): Promise<Map<number, Date>> {
  const { rows } = await getPool().query<{ character_id: string; checked_at: Date }>(
    "SELECT character_id, checked_at FROM pi_colony_checks");
  return new Map(rows.map((r) => [Number(r.character_id), r.checked_at]));
}
