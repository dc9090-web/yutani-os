import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Pool } from "pg";
import { resetDb } from "./helpers.js";
import { closePool } from "../../src/lib/db/client.js";
import {
  getPrices, upsertEsiPrices, upsertJitaPrices, stalePriceIds, touchMissingJitaPrices, type JitaPriceRow,
} from "../../src/lib/db/market-prices.js";

let pool: Pool;

/** A Jita row with only the two headline prices; a test names the other fields it cares about. */
const jita = (typeId: number, sellMin: number | null, buyMax: number | null): JitaPriceRow => ({
  typeId, sellMin, buyMax,
  sellPercentile: null, buyPercentile: null, sellVolume: null, buyVolume: null, sellOrders: null, buyOrders: null,
});

beforeAll(async () => { pool = await resetDb(); }, 60_000);
afterAll(closePool);

describe("market_prices repo", () => {
  it("upserts ESI prices, then Jita prices, without either clearing the other", async () => {
    expect(await upsertEsiPrices([
      { typeId: 34, adjustedPrice: 4.2, averagePrice: 4.5 },
      { typeId: 587, adjustedPrice: 8_000_000, averagePrice: null },
    ])).toBe(2);
    expect(await upsertJitaPrices([jita(34, 3.85, 3.67)])).toBe(1);

    const prices = await getPrices([34, 587, 999999]);
    expect(prices.get(34)).toEqual({ sell: 3.85, buy: 3.67, adjusted: 4.2 });
    expect(prices.get(587)).toEqual({ sell: null, buy: null, adjusted: 8_000_000 });
    expect(prices.has(999999)).toBe(false);
  });

  it("overwrites an existing row and leaves the other source's columns alone", async () => {
    await upsertEsiPrices([{ typeId: 34, adjustedPrice: 4.9, averagePrice: 5.1 }]);
    expect((await getPrices([34])).get(34)).toEqual({ sell: 3.85, buy: 3.67, adjusted: 4.9 });
    await upsertJitaPrices([jita(34, null, null)]);
    expect((await getPrices([34])).get(34)).toEqual({ sell: null, buy: null, adjusted: 4.9 });
  });

  it("returns numbers, not the strings pg gives back for numeric", async () => {
    const price = (await getPrices([34])).get(34)!;
    expect(typeof price.adjusted).toBe("number");
  });

  it("no-ops on empty input", async () => {
    expect(await upsertEsiPrices([])).toBe(0);
    expect(await upsertJitaPrices([])).toBe(0);
    expect(await getPrices([])).toEqual(new Map());
  });

  it("dedupes a repeated type_id within one batch instead of letting ON CONFLICT abort", async () => {
    await expect(upsertEsiPrices([
      { typeId: 44992, adjustedPrice: 1, averagePrice: 1 },
      { typeId: 44992, adjustedPrice: 2, averagePrice: 2 },
    ])).resolves.toBe(1);
    expect((await getPrices([44992])).get(44992)).toEqual({ sell: null, buy: null, adjusted: 2 });

    await expect(upsertJitaPrices([
      jita(44992, 10, 9),
      jita(44992, 20, 19),
    ])).resolves.toBe(1);
    expect((await getPrices([44992])).get(44992)).toEqual({ sell: 20, buy: 19, adjusted: 2 });
  });
});

describe("touchMissingJitaPrices", () => {
  it("gives a brand-new id a NULL-jita row that still drops out of stalePriceIds", async () => {
    expect(await stalePriceIds([424242], 24)).toEqual([424242]);
    expect(await touchMissingJitaPrices([424242])).toBe(1);
    expect(await stalePriceIds([424242], 24)).toEqual([]);
    expect((await getPrices([424242])).get(424242)).toEqual({ sell: null, buy: null, adjusted: null });
  });

  it("bumps updated_at for an existing row without nulling its non-null jita price", async () => {
    await upsertJitaPrices([jita(77001, 5.5, 5.1)]);
    await pool.query("UPDATE market_prices SET updated_at = now() - interval '30 hours' WHERE type_id = 77001");
    expect(await stalePriceIds([77001], 24)).toEqual([77001]);

    await touchMissingJitaPrices([77001]);

    expect(await stalePriceIds([77001], 24)).toEqual([]);
    expect((await getPrices([77001])).get(77001)).toEqual({ sell: 5.5, buy: 5.1, adjusted: null });
  });

  it("no-ops on empty input", async () => {
    expect(await touchMissingJitaPrices([])).toBe(0);
  });
});

describe("stalePriceIds", () => {
  it("reports ids with no row and ids older than the age limit", async () => {
    await upsertJitaPrices([jita(34, 4.2, 4)]);
    await pool.query("UPDATE market_prices SET updated_at = now() - interval '30 hours' WHERE type_id = 34");
    await upsertJitaPrices([jita(35, 8, 7)]);

    expect((await stalePriceIds([34, 35, 36], 24)).sort((a, b) => a - b)).toEqual([34, 36]);
    expect(await stalePriceIds([35], 24)).toEqual([]);
    expect(await stalePriceIds([], 24)).toEqual([]);
  });
});

describe("the fuller Jita columns", () => {
  const depth = async (typeId: number) => (await pool.query(
    `SELECT jita_sell_min, jita_buy_max, jita_sell_percentile, jita_buy_percentile, jita_sell_volume, jita_buy_volume,
       jita_sell_orders, jita_buy_orders, jita_updated_at
     FROM market_prices WHERE type_id = $1`, [typeId])).rows[0];
  const row: JitaPriceRow = {
    typeId: 2389, sellMin: 650, buyMax: 660.4, sellPercentile: 738.5, buyPercentile: 660.3,
    sellVolume: 4248454, buyVolume: 13528660, sellOrders: 10, buyOrders: 35,
  };
  const stored = {
    jita_sell_min: "650", jita_buy_max: "660.4",
    jita_sell_percentile: "738.5", jita_buy_percentile: "660.3", jita_sell_volume: "4248454",
    jita_buy_volume: "13528660", jita_sell_orders: 10, jita_buy_orders: 35,
  };

  it("are written with a Jita timestamp, on insert and on conflict", async () => {
    await upsertJitaPrices([row]);
    expect(await depth(2389)).toEqual({ ...stored, jita_updated_at: expect.any(Date) });

    await pool.query("UPDATE market_prices SET jita_updated_at = now() - interval '30 hours' WHERE type_id = 2389");
    const before = (await depth(2389)).jita_updated_at as Date;
    await upsertJitaPrices([{
      typeId: 2389, sellMin: 651, buyMax: 652, sellPercentile: 653, buyPercentile: 654,
      sellVolume: 655, buyVolume: 656, sellOrders: 657, buyOrders: 658,
    }]);
    const after = await depth(2389);
    expect(after).toEqual({
      jita_sell_min: "651", jita_buy_max: "652", jita_sell_percentile: "653", jita_buy_percentile: "654",
      jita_sell_volume: "655", jita_buy_volume: "656", jita_sell_orders: 657, jita_buy_orders: 658,
      jita_updated_at: expect.any(Date),
    });
    expect((after.jita_updated_at as Date).getTime()).toBeGreaterThan(before.getTime());
  });

  it("are left alone by the ESI upsert and by a touch", async () => {
    await upsertJitaPrices([row]);
    await pool.query("UPDATE market_prices SET jita_updated_at = '2026-01-01T00:00:00Z' WHERE type_id = 2389");

    await upsertEsiPrices([{ typeId: 2389, adjustedPrice: 500, averagePrice: 510 }]);
    await touchMissingJitaPrices([2389]);

    expect(await depth(2389)).toEqual({ ...stored, jita_updated_at: new Date("2026-01-01T00:00:00Z") });
  });

  it("have no Jita timestamp on a type only ever touched", async () => {
    await touchMissingJitaPrices([515151]);
    expect((await depth(515151)).jita_updated_at).toBeNull();
  });
});
