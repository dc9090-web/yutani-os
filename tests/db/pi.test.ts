import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import type { Pool } from "pg";
import { resetDb, resetSde } from "./helpers.js";
import { closePool } from "../../src/lib/db/client.js";
import { importSde } from "../../src/lib/sde/import.js";
import { FIXTURE_ZIP } from "../sde/fixture.js";
import { loadPiMarket } from "../../src/lib/pages/pi.js";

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
    expect(await loadPiMarket()).toEqual({ products: [], planetTypes: [], pricesAsOf: null });
  });

  it("is empty before the game data is imported", async () => {
    await resetSde(pool);
    expect(await loadPiMarket()).toEqual({ products: [], planetTypes: [], pricesAsOf: null });
  });
});
