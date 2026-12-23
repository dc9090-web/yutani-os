import { hasScope, PLANETS_SCOPE } from "../auth/sso.js";
import { listCharacters } from "../db/characters.js";
import {
  EXTRACTOR_CONTROL_GROUP_ID, FACTORY_GROUP_ID, getPiBuildingRows, getPiCharacterSkillRows, getPiExtractorRows,
  getPiProductRows, getPiSchematicRows, getPlanetRows, getPlanetsById, getStargateEdges, getSystemRows, getTypeGroups,
  LAUNCHPAD_GROUP_ID, STORAGE_GROUP_ID, type PiBuildingRow, type PiProductRow, type PiSchematicRow,
} from "../db/pi.js";
import { getColonies, getColonyChecks, type ColonyPinRow } from "../db/pi-colonies.js";
import { getObservations } from "../db/pi-observations.js";
import { tagsByCharacter } from "../db/tags.js";
import { colonyReadings } from "../pi/colonies/readings.js";
import type { Colony, ColonyExtractor, ColonyFactoryGroup, PiColoniesData } from "../pi/colonies/types.js";
import { planetLabel } from "../pi/format.js";
import { PI_GROUP_TIERS } from "../pi/groups.js";
import { JITA_SYSTEM_ID, MAX_SEARCH_JUMPS, routesFrom } from "../pi/planner/map.js";
import { withColonyReadings } from "../pi/planner/observations.js";
import type { PiBuildingTypes, PiMarketData, PiObservations, PiPlanetType, PiPrice, PiProduct, PiRecipe, PiSystem, PiSystemPlanet, PlannerCharacter } from "../pi/types.js";
import { secClass } from "../view/format.js";

const num = (v: string | null): number | null => (v === null ? null : Number(v));
/** A price of zero or less is no price. */
const isk = (v: string | null): number | null => (Number(v) > 0 ? Number(v) : null);

function priceOf(row: PiProductRow): PiPrice | null {
  if (row.jitaUpdatedAt === null) return null;
  return {
    sell: isk(row.sell),
    buy: isk(row.buy),
    sellPercentile: isk(row.sellPercentile),
    buyPercentile: isk(row.buyPercentile),
    sellVolume: num(row.sellVolume),
    buyVolume: num(row.buyVolume),
    sellOrders: row.sellOrders,
    buyOrders: row.buyOrders,
    jitaAt: row.jitaUpdatedAt.toISOString(),
  };
}

/** Recipes keyed by the type they make. */
function recipesByOutput(rows: PiSchematicRow[]): Map<number, PiRecipe> {
  const inputs = new Map<number, PiRecipe["inputs"]>();
  for (const r of rows.filter((r) => r.isInput)) {
    const list = inputs.get(r.schematicId) ?? [];
    list.push({ typeId: r.typeId, quantity: r.quantity });
    inputs.set(r.schematicId, list);
  }
  return new Map(rows.filter((r) => !r.isInput).map((r) => [
    r.typeId,
    { cycleSeconds: r.cycleSeconds, outputQuantity: r.quantity, inputs: inputs.get(r.schematicId) ?? [] },
  ]));
}

/** Factories share one group, so only the end of the name tells them apart. */
const FACTORY_NAME_ENDINGS = [
  ["Basic Industry Facility", "basic"],
  ["Advanced Industry Facility", "advanced"],
  ["High-Tech Production Plant", "hightech"],
] as const;

function buildingRole({ groupId, name }: PiBuildingRow): keyof PiBuildingTypes | undefined {
  switch (groupId) {
    case EXTRACTOR_CONTROL_GROUP_ID: return "ecu";
    case STORAGE_GROUP_ID: return "storage";
    case LAUNCHPAD_GROUP_ID: return "launchpad";
    default: return FACTORY_NAME_ENDINGS.find(([ending]) => name.endsWith(ending))?.[1];
  }
}

/** Building types by planet type. One that lacks a building every planet type has is left out. */
function buildingsByPlanetType(rows: PiBuildingRow[]): Record<number, PiBuildingTypes> {
  const found = new Map<number, Partial<PiBuildingTypes>>();
  for (const row of rows) {
    const role = buildingRole(row);
    if (role) found.set(row.planetTypeId, { ...found.get(row.planetTypeId), [role]: row.typeId });
  }
  return Object.fromEntries([...found].flatMap(([planetTypeId, types]) => {
    const { ecu, basic, advanced, hightech = null, storage, launchpad } = types;
    if (!ecu || !basic || !advanced || !storage || !launchpad) return [];
    return [[planetTypeId, { ecu, basic, advanced, hightech, storage, launchpad }]];
  }));
}

/** The tag, in lower case, that marks a character as one that does PI. */
const PI_TAG = "pi";

/** Everything the PI page shows. Empty until the game data, recipes included, is imported. */
export async function loadPiMarket(): Promise<PiMarketData> {
  const [productRows, schematicRows, extractorRows, buildingRows] = await Promise.all([
    getPiProductRows(),
    getPiSchematicRows(),
    getPiExtractorRows(),
    getPiBuildingRows(),
  ]);
  // An install from before PI has the product types already, but no recipes until its next import.
  if (schematicRows.length === 0) return { products: [], planetTypes: [], buildings: {}, pricesAsOf: null };
  const recipes = recipesByOutput(schematicRows);

  const planets = new Map<number, PiPlanetType>();
  const yieldedOn = new Map<number, Set<number>>();
  for (const { resourceTypeId, planetTypeId, planetName } of extractorRows) {
    planets.set(planetTypeId, { typeId: planetTypeId, name: planetName.replace(/^Planet \((.+)\)$/, "$1") });
    const on = yieldedOn.get(resourceTypeId) ?? new Set<number>();
    yieldedOn.set(resourceTypeId, on.add(planetTypeId));
  }

  const products: PiProduct[] = productRows.map((row) => ({
    typeId: row.typeId,
    name: row.name,
    tier: PI_GROUP_TIERS[row.groupId]!,
    volume: row.volume,
    recipe: recipes.get(row.typeId) ?? null,
    planetTypeIds: [...(yieldedOn.get(row.typeId) ?? [])].sort((a, b) => a - b),
    price: priceOf(row),
  }));
  // The rows arrive in name order and the sort is stable.
  products.sort((a, b) => a.tier - b.tier);

  // ISO strings of one form sort as their times do.
  const dates = products.flatMap((p) => p.price?.jitaAt ?? []).sort();

  return {
    products,
    planetTypes: [...planets.values()].sort((a, b) => a.name.localeCompare(b.name)),
    buildings: buildingsByPlanetType(buildingRows),
    pricesAsOf: dates[0] ?? null,
  };
}

export async function loadPlannerCharacters(): Promise<PlannerCharacter[]> {
  return (await getPiCharacterSkillRows()).map((row) => ({
    id: Number(row.id),
    name: row.name,
    ccLevel: row.commandCenterUpgrades,
    // One colony without the skill, one more per level.
    planets: row.consolidation + 1,
    customsCodeExpertise: row.customsCodeExpertise,
    accounting: row.accounting,
    brokerRelations: row.brokerRelations,
  }));
}

/** Low-sec systems within MAX_SEARCH_JUMPS of Jita with their planets, nearest first, then by name.
 *  Empty when the map tables are empty. */
export async function loadPlannerSystems(): Promise<PiSystem[]> {
  const edges = await getStargateEdges();
  if (edges.length === 0) return [];
  // Every system on a gate: the route figures need the security of those passed through too.
  const rows = await getSystemRows([...new Set(edges.flat())]);
  const highsec = new Set(rows.filter((r) => secClass(r.security) === "sec-high").map((r) => r.id));
  const routes = routesFrom(JITA_SYSTEM_ID, edges, (id) => highsec.has(id), MAX_SEARCH_JUMPS);

  const systems = new Map<number, PiSystem>();
  for (const { id, name, security } of rows) {
    const route = routes.get(id);
    if (route && secClass(security) === "sec-low") systems.set(id, { id, name, security, ...route, planets: [] });
  }

  const [planetRows, extractorRows] = await Promise.all([getPlanetRows([...systems.keys()]), getPiExtractorRows()]);
  // The planet types that yield a raw resource, as loadPiMarket lists them.
  const piTypes = new Set(extractorRows.map((r) => r.planetTypeId));
  for (const { id, systemId, typeId, index } of planetRows) {
    const planet: PiSystemPlanet = { id, typeId, index };
    if (piTypes.has(typeId)) systems.get(systemId)!.planets.push(planet);
  }

  return [...systems.values()].sort((a, b) => a.jumps - b.jumps || a.name.localeCompare(b.name));
}

/** Typed readings plus the colonies' own; a colony reading replaces a typed one for the same planet and resource. */
export async function loadPiObservations(colonies: Colony[] = []): Promise<PiObservations> {
  return withColonyReadings(await getObservations(), colonyReadings(colonies));
}

function extractorOf(pin: ColonyPinRow): ColonyExtractor {
  return {
    productTypeId: pin.productTypeId,
    heads: pin.heads ?? 0,
    qtyPerCycle: pin.qtyPerCycle,
    cycleSeconds: pin.cycleSeconds,
    installAt: pin.installTime?.toISOString() ?? null,
    expiryAt: pin.expiryTime?.toISOString() ?? null,
  };
}

/** One group per product; `outputs` is schematic id → type made. */
function factoryGroups(pins: ColonyPinRow[], outputs: ReadonlyMap<number, number>): ColonyFactoryGroup[] {
  const counts = new Map<number | null, number>();
  for (const { schematicId } of pins) {
    const output = schematicId === null ? null : outputs.get(schematicId) ?? null;
    counts.set(output, (counts.get(output) ?? 0) + 1);
  }
  return [...counts].map(([outputTypeId, count]) => ({ outputTypeId, count }));
}

function stockOf(pins: ColonyPinRow[]): Colony["stock"] {
  const amounts = new Map<number, number>();
  for (const { typeId, amount } of pins.flatMap((p) => p.contents)) amounts.set(typeId, (amounts.get(typeId) ?? 0) + amount);
  return [...amounts].map(([typeId, amount]) => ({ typeId, amount })).sort((a, b) => a.typeId - b.typeId);
}

/** Every character's colonies as last stored, with the names the game data has for them. */
export async function loadPiColonies(): Promise<PiColoniesData> {
  const [characters, skilled, checks, rows, schematicRows, tags] = await Promise.all([
    listCharacters(), loadPlannerCharacters(), getColonyChecks(), getColonies(), getPiSchematicRows(), tagsByCharacter(),
  ]);
  const [planetRows, systemRows, groups] = await Promise.all([
    getPlanetsById([...new Set(rows.map((c) => c.planetId))]),
    getSystemRows([...new Set(rows.map((c) => c.solarSystemId))]),
    getTypeGroups([...new Set(rows.flatMap((c) => c.pins.map((p) => p.typeId)))]),
  ]);
  const slots = new Map(skilled.map((c) => [c.id, c.planets]));
  const names = new Map(characters.map((c) => [c.id, c.name]));
  const planets = new Map(planetRows.map((p) => [p.id, p]));
  const systems = new Map(systemRows.map((s) => [s.id, s]));
  const outputs = new Map(schematicRows.filter((r) => !r.isInput).map((r) => [r.schematicId, r.typeId]));

  const colonies = rows.map((row): Colony => {
    const planet = planets.get(row.planetId);
    const system = systems.get(row.solarSystemId);
    const systemName = system?.name ?? `System ${row.solarSystemId}`;
    const inGroup = (groupId: number) => row.pins.filter((p) => groups.get(p.typeId) === groupId);
    return {
      characterId: row.characterId,
      characterName: names.get(row.characterId) ?? `Character ${row.characterId}`,
      planetId: row.planetId,
      planetName: planet ? planetLabel(systemName, planet.index) : `Planet ${row.planetId}`,
      planetType: row.planetType.charAt(0).toUpperCase() + row.planetType.slice(1),
      systemId: row.solarSystemId,
      systemName,
      security: system?.security ?? null,
      ccLevel: row.upgradeLevel,
      lastUpdate: row.lastUpdate.toISOString(),
      extractors: inGroup(EXTRACTOR_CONTROL_GROUP_ID).map(extractorOf),
      factories: factoryGroups(inGroup(FACTORY_GROUP_ID), outputs),
      stock: stockOf(row.pins),
    };
  });

  // The owner tags the characters that do PI. Once anyone has the tag, the rest are left off the tab,
  // save one that runs a colony all the same.
  const tagged = new Set([...tags].filter(([, names]) => names.some((n) => n.toLowerCase() === PI_TAG)).map(([id]) => id));
  const owners = new Set(rows.map((c) => c.characterId));
  const shown = (id: number) => tagged.size === 0 || tagged.has(id) || owners.has(id);

  return {
    characters: characters
      .filter((c) => shown(c.id))
      .map((c) => ({
        id: c.id,
        name: c.name,
        planets: slots.get(c.id) ?? 1,
        hasScope: hasScope(c, PLANETS_SCOPE),
        checkedAt: checks.get(c.id)?.toISOString() ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    colonies: colonies.sort((a, b) => a.characterName.localeCompare(b.characterName) || a.planetName.localeCompare(b.planetName)),
  };
}
