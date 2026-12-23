import { describe, it, expect, vi } from "vitest";
import { FUZZWORK_CHUNK, fetchAggregates, parsePrice } from "../../src/lib/market/fuzzwork.js";

/** The fields a response without `percentile`, `volume` or `orderCount` leaves empty. */
const NO_DEPTH = {
  sellPercentile: null, buyPercentile: null, sellVolume: null, buyVolume: null, sellOrders: null, buyOrders: null,
};

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

describe("parsePrice", () => {
  it("parses the string values Fuzzwork sends", () => {
    expect(parsePrice("3.85")).toBe(3.85);
    expect(parsePrice("15207338606.0")).toBe(15207338606);
  });
  it("maps the empty-market shapes to null", () => {
    expect(parsePrice("0")).toBeNull();       // string zero — spec §3
    expect(parsePrice(0)).toBeNull();         // numeric zero — research §4, verified with PLEX
    expect(parsePrice(undefined)).toBeNull();
    expect(parsePrice(null)).toBeNull();
    expect(parsePrice("")).toBeNull();
    expect(parsePrice("not a number")).toBeNull();
  });
});

describe("fetchAggregates", () => {
  it("asks Jita for one chunk, parses sell.min and buy.max, and sends the user agent", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      "34": { buy: { max: "3.67", min: "0.01" }, sell: { min: "3.85", max: "38420.0" } },
      "587": { buy: { max: "0" }, sell: { min: "0" } },
    }));
    const rows = await fetchAggregates([34, 587], fetchImpl as unknown as typeof fetch, "EVE/0.1 ops@example.com");

    expect(rows).toEqual([
      { typeId: 34, sellMin: 3.85, buyMax: 3.67, ...NO_DEPTH },
      { typeId: 587, sellMin: null, buyMax: null, ...NO_DEPTH },
    ]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://market.fuzzwork.co.uk/aggregates/?region=10000002&types=34,587");
    expect((init.headers as Record<string, string>)["User-Agent"]).toBe("EVE/0.1 ops@example.com");
  });

  it("chunks at 500 ids per request and deduplicates", async () => {
    const ids = [...Array(1201).keys()].map((i) => i + 1);
    const seen: number[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      const types = new URL(url).searchParams.get("types")!.split(",");
      seen.push(types.length);
      return jsonResponse(Object.fromEntries(types.map((t) => [t, { sell: { min: "1.5" }, buy: { max: "1.0" } }])));
    });
    const rows = await fetchAggregates([...ids, 1, 2], fetchImpl as unknown as typeof fetch, "ua");
    expect(FUZZWORK_CHUNK).toBe(500);
    expect(seen).toEqual([500, 500, 201]);
    expect(rows).toHaveLength(1201);
    expect(rows[0]).toEqual({ typeId: 1, sellMin: 1.5, buyMax: 1, ...NO_DEPTH });
  });

  it("skips a type the response leaves out rather than blanking it", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ "34": { sell: { min: "3.85" }, buy: { max: "3.67" } } }));
    expect(await fetchAggregates([34, 44992], fetchImpl as unknown as typeof fetch, "ua"))
      .toEqual([{ typeId: 34, sellMin: 3.85, buyMax: 3.67, ...NO_DEPTH }]);
  });

  it("keeps the 5% price, volume and order count of each side", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ "2389": {
      buy: { max: "660.4", percentile: "660.3172127912151", volume: "13528660.0", orderCount: "35" },
      sell: { min: "650.0", percentile: "738.5492962851899", volume: "4248454.0", orderCount: "10" } } }));
    const rows = await fetchAggregates([2389], fetchImpl as unknown as typeof fetch, "ua");
    expect(rows).toEqual([{ typeId: 2389, sellMin: 650, buyMax: 660.4, sellPercentile: 738.5492962851899,
      buyPercentile: 660.3172127912151, sellVolume: 4248454, buyVolume: 13528660, sellOrders: 10, buyOrders: 35 }]);
  });

  it("maps an empty side's zeros to null for every field", async () => {
    const zero = { weightedAverage: 0, max: 0, min: 0, stddev: 0, median: 0, volume: 0, orderCount: 0, percentile: 0 };
    const fetchImpl = vi.fn(async () => jsonResponse({ "1": { buy: zero, sell: zero } }));
    const rows = await fetchAggregates([1], fetchImpl as unknown as typeof fetch, "ua");
    expect(rows[0]).toEqual({ typeId: 1, sellMin: null, buyMax: null, ...NO_DEPTH });
  });

  it("throws on a non-2xx response", async () => {
    const fetchImpl = vi.fn(async () => new Response("Request-URI Too Large", { status: 414 }));
    await expect(fetchAggregates([34], fetchImpl as unknown as typeof fetch, "ua")).rejects.toThrow(/414/);
  });

  it("does not call fetch at all for an empty type list", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}));
    expect(await fetchAggregates([], fetchImpl as unknown as typeof fetch, "ua")).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
