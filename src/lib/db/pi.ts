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

/** One colony building and the planet type it is built on. */
export interface PiBuildingRow {
  typeId: number;
  groupId: number;
  name: string;
  planetTypeId: number;
}

/** One character's levels in the skills the planner reads. The bigint `id` stays the string `pg` returns. */
export interface PiCharacterSkillRow {
  id: string;
  name: string;
  consolidation: number;
  commandCenterUpgrades: number;
  customsCodeExpertise: number;
  accounting: number;
  brokerRelations: number;
}

const INTERPLANETARY_CONSOLIDATION = 2495;
const COMMAND_CENTER_UPGRADES = 2505;
const CUSTOMS_CODE_EXPERTISE = 33467;
const ACCOUNTING = 16622;
const BROKER_RELATIONS = 3446;

/** The skills getPiCharacterSkillRows reads. */
export const PI_SKILL_IDS: readonly number[] = [
  INTERPLANETARY_CONSOLIDATION, COMMAND_CENTER_UPGRADES, CUSTOMS_CODE_EXPERTISE, ACCOUNTING, BROKER_RELATIONS,
];

export const EXTRACTOR_GROUP_ID = 1026;
/** The buildings of a colony that extract and that make something. */
export const EXTRACTOR_CONTROL_GROUP_ID = 1063;
export const FACTORY_GROUP_ID = 1028;
export const STORAGE_GROUP_ID = 1029;
export const LAUNCHPAD_GROUP_ID = 1030;
export const HARVESTER_TYPE_ATTRIBUTE = 709;
export const PLANET_RESTRICTION_ATTRIBUTE = 1632;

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

/** Published colony buildings (groups 1028, 1029, 1030, 1063) with the planet type each is built on (attribute 1632). */
export async function getPiBuildingRows(): Promise<PiBuildingRow[]> {
  const { rows } = await getPool().query<PiBuildingRow>(
    `SELECT t.id AS "typeId", t.group_id AS "groupId", t.name, p.value::int AS "planetTypeId"
     FROM sde_types t JOIN sde_type_attributes p ON p.type_id = t.id AND p.attribute_id = $2
     WHERE t.group_id = ANY($1::int[]) AND t.published
     ORDER BY t.id`,
    [[FACTORY_GROUP_ID, STORAGE_GROUP_ID, LAUNCHPAD_GROUP_ID, EXTRACTOR_CONTROL_GROUP_ID], PLANET_RESTRICTION_ATTRIBUTE]);
  return rows;
}

/** Every character by name. A skill the character does not have is level 0. */
export async function getPiCharacterSkillRows(): Promise<PiCharacterSkillRow[]> {
  const level = (param: number) => `COALESCE(MAX(s.active_level) FILTER (WHERE s.skill_id = $${param}), 0)::int`;
  const { rows } = await getPool().query<PiCharacterSkillRow>(
    `SELECT c.id, c.name,
       ${level(1)} AS consolidation,
       ${level(2)} AS "commandCenterUpgrades",
       ${level(3)} AS "customsCodeExpertise",
       ${level(4)} AS accounting,
       ${level(5)} AS "brokerRelations"
     FROM characters c LEFT JOIN character_skills s ON s.character_id = c.id
     GROUP BY c.id
     ORDER BY c.name, c.id`,
    [...PI_SKILL_IDS]);
  return rows;
}

/** One [origin, destination] pair per stargate. */
export async function getStargateEdges(): Promise<[number, number][]> {
  const { rows } = await getPool().query<{ from: number; to: number }>(
    `SELECT solar_system_id AS "from", destination_system_id AS "to" FROM sde_stargates`);
  return rows.map((r) => [r.from, r.to]);
}

export async function getSystemRows(ids: number[]): Promise<{ id: number; name: string; security: number }[]> {
  const { rows } = await getPool().query<{ id: number; name: string; security: number }>(
    `SELECT id, name, COALESCE(security_status, 0) AS security
     FROM sde_solar_systems WHERE id = ANY($1::int[])`, [ids]);
  return rows;
}

/** By system, then celestial index. */
export async function getPlanetRows(systemIds: number[]): Promise<{ id: number; systemId: number; typeId: number; index: number }[]> {
  const { rows } = await getPool().query<{ id: number; systemId: number; typeId: number; index: number }>(
    `SELECT id, solar_system_id AS "systemId", type_id AS "typeId", celestial_index AS "index"
     FROM sde_planets WHERE solar_system_id = ANY($1::int[])
     ORDER BY solar_system_id, celestial_index`, [systemIds]);
  return rows;
}

/** Planets by id: each one's system, type and celestial index. */
export async function getPlanetsById(ids: number[]): Promise<{ id: number; systemId: number; typeId: number; index: number }[]> {
  const { rows } = await getPool().query<{ id: number; systemId: number; typeId: number; index: number }>(
    `SELECT id, solar_system_id AS "systemId", type_id AS "typeId", celestial_index AS "index"
     FROM sde_planets WHERE id = ANY($1::int[])`, [ids]);
  return rows;
}

/** type id → group id for the given types, unpublished ones included (command centers are). */
export async function getTypeGroups(typeIds: number[]): Promise<Map<number, number>> {
  const { rows } = await getPool().query<{ id: number; groupId: number }>(
    `SELECT id, group_id AS "groupId" FROM sde_types WHERE id = ANY($1::int[])`, [typeIds]);
  return new Map(rows.map((r) => [r.id, r.groupId]));
}
