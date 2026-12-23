import {
  getPiCharacterSkillRows, getPiExtractorRows, getPiProductRows, getPiSchematicRows,
  getPlanetRows, getStargateEdges, getSystemRows, type PiProductRow, type PiSchematicRow,
} from "../db/pi.js";
import { getObservations } from "../db/pi-observations.js";
import { PI_GROUP_TIERS } from "../pi/groups.js";
import { JITA_SYSTEM_ID, MAX_SEARCH_JUMPS, routesFrom } from "../pi/planner/map.js";
import type { PiMarketData, PiObservations, PiPlanetType, PiPrice, PiProduct, PiRecipe, PiSystem, PiSystemPlanet, PlannerCharacter } from "../pi/types.js";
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

/** Everything the PI page shows. Empty until the game data, recipes included, is imported. */
export async function loadPiMarket(): Promise<PiMarketData> {
  const [productRows, schematicRows, extractorRows] = await Promise.all([
    getPiProductRows(),
    getPiSchematicRows(),
    getPiExtractorRows(),
  ]);
  // An install from before PI has the product types already, but no recipes until its next import.
  if (schematicRows.length === 0) return { products: [], planetTypes: [], pricesAsOf: null };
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

export async function loadPiObservations(): Promise<PiObservations> {
  return getObservations();
}
