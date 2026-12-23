import { getPool } from "./client.js";
import { PI_GROUP_IDS } from "../pi/groups.js";

/** The `numeric` columns stay the strings `pg` returns; pages/pi.ts converts them. */
export interface PiProductRow {
  typeId: number;
  groupId: number;
  name: string;
  volume: number | null;
  sell: string | null;
  buy: string | null;
  sellPercentile: string | null;
  buyPercentile: string | null;
  sellVolume: string | null;
  buyVolume: string | null;
  sellOrders: number | null;
  buyOrders: number | null;
  /** null when Fuzzwork has never answered for the type, with or without a market_prices row. */
  jitaUpdatedAt: Date | null;
}

/** One line of a schematic: an input, or (`isInput` false) what it makes. */
export interface PiSchematicRow {
  schematicId: number;
  cycleSeconds: number;
  typeId: number;
  isInput: boolean;
  quantity: number;
}

/** One extractor's resource and the planet type it is built on. */
export interface PiExtractorRow {
  resourceTypeId: number;
  planetTypeId: number;
  planetName: string;
}

const EXTRACTOR_GROUP_ID = 1026;
const HARVESTER_TYPE_ATTRIBUTE = 709;
const PLANET_RESTRICTION_ATTRIBUTE = 1632;

export async function getPiProductRows(): Promise<PiProductRow[]> {
  const { rows } = await getPool().query<PiProductRow>(
    `SELECT t.id AS "typeId", t.group_id AS "groupId", t.name, t.volume,
       p.jita_sell_min AS sell, p.jita_buy_max AS buy,
       p.jita_sell_percentile AS "sellPercentile", p.jita_buy_percentile AS "buyPercentile",
       p.jita_sell_volume AS "sellVolume", p.jita_buy_volume AS "buyVolume",
       p.jita_sell_orders AS "sellOrders", p.jita_buy_orders AS "buyOrders",
       p.jita_updated_at AS "jitaUpdatedAt"
     FROM sde_types t LEFT JOIN market_prices p ON p.type_id = t.id
     WHERE t.group_id = ANY($1::int[]) AND t.published
     ORDER BY t.name`, [PI_GROUP_IDS]);
  return rows;
}

/** Every schematic line, inputs in type id order. */
export async function getPiSchematicRows(): Promise<PiSchematicRow[]> {
  const { rows } = await getPool().query<PiSchematicRow>(
    `SELECT s.id AS "schematicId", s.cycle_time AS "cycleSeconds", m.type_id AS "typeId",
       m.is_input AS "isInput", m.quantity
     FROM sde_planet_schematics s JOIN sde_planet_schematic_types m ON m.schematic_id = s.id
     ORDER BY s.id, m.type_id`);
  return rows;
}

/** Planet types are unpublished in the SDE, so only the extractor itself must be published. */
export async function getPiExtractorRows(): Promise<PiExtractorRow[]> {
  const { rows } = await getPool().query<PiExtractorRow>(
    `SELECT r.value::int AS "resourceTypeId", planet.id AS "planetTypeId", planet.name AS "planetName"
     FROM sde_types e
     JOIN sde_type_attributes r ON r.type_id = e.id AND r.attribute_id = $2
     JOIN sde_type_attributes p ON p.type_id = e.id AND p.attribute_id = $3
     JOIN sde_types planet ON planet.id = p.value::int
     WHERE e.group_id = $1 AND e.published`,
    [EXTRACTOR_GROUP_ID, HARVESTER_TYPE_ATTRIBUTE, PLANET_RESTRICTION_ATTRIBUTE]);
  return rows;
}
