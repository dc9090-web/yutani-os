import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import type { Pool } from "pg";
import { resetDb, resetSde } from "./helpers.js";
import { closePool } from "../../src/lib/db/client.js";
import { importSde } from "../../src/lib/sde/import.js";
import { FIXTURE_ZIP } from "../sde/fixture.js";
import { upsertCharacter } from "../../src/lib/db/characters.js";
import { getPiBuildingRows } from "../../src/lib/db/pi.js";
import { loadPiMarket, loadPlannerCharacters } from "../../src/lib/pages/pi.js";

const COOLANT = 9832;
const WATER = 3645;
const ELECTROLYTES = 2390;

let pool: Pool;

beforeAll(async () => {
  pool = await resetDb();
  await resetSde(pool);
  await importSde(FIXTURE_ZIP, pool);
}, 120_000);
beforeEach(async () => { await pool.query("TRUNCATE market_prices"); });
afterAll(closePool);

/** A Jita answer for one type; `at` null is a row only ESI has written. */
async function price(typeId: number, sell: number | null, buy: number | null, at: string | null): Promise<void> {
  await pool.query(
    `INSERT INTO market_prices (type_id, jita_sell_min, jita_buy_max, jita_updated_at, updated_at)
     VALUES ($1, $2, $3, $4, now())`,
    [typeId, sell, buy, at]);
}

async function product(typeId: number) {
  const found = (await loadPiMarket()).products.find((p) => p.typeId === typeId);
  expect(found).toBeDefined();
  return found!;
}

describe("loadPiMarket", () => {
  it("reads a made product with its tier, recipe and Jita price", async () => {
    await pool.query(
      `INSERT INTO market_prices (type_id, jita_sell_min, jita_buy_max, jita_sell_percentile,
         jita_buy_percentile, jita_sell_volume, jita_buy_volume, jita_sell_orders, jita_buy_orders,
         jita_updated_at, updated_at)
       VALUES ($1, 11700, 10900, 11800.5, 10800.25, 500000, 250000, 42, 17, '2026-12-23T10:00:00Z', now())`,
      [COOLANT]);

    expect(await product(COOLANT)).toEqual({
      typeId: COOLANT,
      name: "Coolant",
      tier: 2,
      volume: expect.any(Number),
      recipe: {
        cycleSeconds: 3600,
        outputQuantity: 5,
        inputs: [{ typeId: ELECTROLYTES, quantity: 40 }, { typeId: WATER, quantity: 40 }],
      },
      planetTypeIds: [],
      price: {
        sell: 11700, buy: 10900, sellPercentile: 11800.5, buyPercentile: 10800.25,
        sellVolume: 500000, buyVolume: 250000, sellOrders: 42, buyOrders: 17,
        jitaAt: "2026-12-23T10:00:00.000Z",
      },
    });
  });

  it("names the planet types of each raw resource, and the eight types once", async () => {
    const { products, planetTypes } = await loadPiMarket();

    const raw = products.filter((p) => p.tier === 0);
    expect(raw.length).toBeGreaterThan(0);
    const known = new Set(planetTypes.map((t) => t.typeId));
    for (const p of raw) {
      expect(p.recipe).toBeNull();
      expect(p.planetTypeIds.length).toBeGreaterThan(0);
      expect(p.planetTypeIds).toEqual([...p.planetTypeIds].sort((a, b) => a - b));
      expect(p.planetTypeIds.filter((id) => !known.has(id))).toEqual([]);
    }
    expect(planetTypes.map((t) => t.name)).toEqual(
      ["Barren", "Gas", "Ice", "Lava", "Oceanic", "Plasma", "Storm", "Temperate"]);
  });

  it("orders products by tier, then name", async () => {
    const { products } = await loadPiMarket();
    const sorted = [...products].sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name));
    expect(products.map((p) => p.name)).toEqual(sorted.map((p) => p.name));
  });

  it("gives a product with no market_prices row no price, and no date when nothing is priced", async () => {
    expect((await product(WATER)).price).toBeNull();
    expect((await loadPiMarket()).pricesAsOf).toBeNull();
  });

  it("gives a row Fuzzwork never answered no price", async () => {
    await price(COOLANT, 11700, 10900, null);
    expect((await product(COOLANT)).price).toBeNull();
    expect((await loadPiMarket()).pricesAsOf).toBeNull();
  });

  it("dates the prices by the oldest priced product", async () => {
    await price(COOLANT, 11700, 10900, "2026-12-23T10:00:00Z");
    await price(WATER, 500, 400, "2026-12-22T08:30:00Z");
    await price(ELECTROLYTES, 600, 500, null);
    expect((await loadPiMarket()).pricesAsOf).toBe("2026-12-22T08:30:00.000Z");
  });

  it("reads a missing or non-positive price as null, never zero", async () => {
    await price(COOLANT, 0, null, "2026-12-23T10:00:00Z");
    expect((await product(COOLANT)).price).toEqual({
      sell: null, buy: null, sellPercentile: null, buyPercentile: null,
      sellVolume: null, buyVolume: null, sellOrders: null, buyOrders: null,
      jitaAt: "2026-12-23T10:00:00.000Z",
    });
  });

  it("keeps a recipe input whose type is missing from the game data", async () => {
    await pool.query("DELETE FROM sde_types WHERE id = $1", [WATER]);
    expect((await product(COOLANT)).recipe!.inputs).toEqual([
      { typeId: ELECTROLYTES, quantity: 40 }, { typeId: WATER, quantity: 40 },
    ]);
  });

  it("is empty on an install whose game data predates the recipes", async () => {
    await pool.query("TRUNCATE sde_planet_schematics, sde_planet_schematic_types");
    expect(await loadPiMarket()).toEqual({ products: [], planetTypes: [], buildings: {}, pricesAsOf: null });
  });

  it("is empty before the game data is imported", async () => {
    await resetSde(pool);
    expect(await loadPiMarket()).toEqual({ products: [], planetTypes: [], buildings: {}, pricesAsOf: null });
  });
});

describe("getPiBuildingRows", () => {
  it("lists published colony buildings with the planet type each is built on", async () => {
    await resetSde(pool);
    const building = async (id: number, groupId: number, published: boolean, planetTypeId: number | null) => {
      await pool.query("INSERT INTO sde_types (id, group_id, name, published) VALUES ($1, $2, $3, $4)",
        [id, groupId, `Building ${id}`, published]);
      if (planetTypeId !== null) {
        await pool.query("INSERT INTO sde_type_attributes (type_id, attribute_id, value) VALUES ($1, 1632, $2)", [id, planetTypeId]);
      }
    };
    await building(2848, 1063, true, 2016);
    await building(2473, 1028, true, 2016);
    await building(2541, 1029, true, 2016);
    await building(2543, 1030, true, 13);
    await building(2524, 1027, true, 2016); // a command center: not part of a template
    await building(2542, 1030, false, 2016);
    await building(2540, 1029, true, null);

    const rows = await getPiBuildingRows();
    expect(rows.sort((a, b) => a.typeId - b.typeId)).toEqual([
      { typeId: 2473, groupId: 1028, name: "Building 2473", planetTypeId: 2016 },
      { typeId: 2541, groupId: 1029, name: "Building 2541", planetTypeId: 2016 },
      { typeId: 2543, groupId: 1030, name: "Building 2543", planetTypeId: 13 },
      { typeId: 2848, groupId: 1063, name: "Building 2848", planetTypeId: 2016 },
    ]);
  });
});

describe("loadPlannerCharacters", () => {
  // Past the int4 range, as newer EVE character ids are.
  const SASHA = 2_150_000_001;
  const TRILL = 1;

  beforeEach(async () => { await pool.query("TRUNCATE characters CASCADE"); });

  async function character(id: number, name: string): Promise<void> {
    await upsertCharacter({ id, name, refreshTokenEnc: "enc", scopes: ["esi-skills.read_skills.v1"] });
  }

  /** `active` is the level that counts; `trained` can be higher on an Alpha clone. */
  async function skill(characterId: number, skillId: number, active: number, trained = active): Promise<void> {
    await pool.query(
      `INSERT INTO character_skills (character_id, skill_id, trained_level, active_level, skillpoints)
       VALUES ($1, $2, $3, $4, 1000)`,
      [characterId, skillId, trained, active]);
  }

  it("reads each character's five skills at their active level, ordered by name", async () => {
    await character(TRILL, "Trill");
    await character(SASHA, "Sasha");
    await skill(TRILL, 3300, 5); // Gunnery: not a skill the planner reads
    await skill(SASHA, 2495, 5);
    await skill(SASHA, 2505, 4, 5);
    await skill(SASHA, 33467, 3);
    await skill(SASHA, 16622, 2);
    await skill(SASHA, 3446, 1);

    // toEqual on the whole array: no token or scope field comes along.
    expect(await loadPlannerCharacters()).toEqual([
      { id: SASHA, name: "Sasha", ccLevel: 4, planets: 6, customsCodeExpertise: 3, accounting: 2, brokerRelations: 1 },
      { id: TRILL, name: "Trill", ccLevel: 0, planets: 1, customsCodeExpertise: 0, accounting: 0, brokerRelations: 0 },
    ]);
  });

  it("is empty with no characters", async () => {
    expect(await loadPlannerCharacters()).toEqual([]);
  });
});
