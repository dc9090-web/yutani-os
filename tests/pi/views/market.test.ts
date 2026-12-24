import { describe, expect, it } from "vitest";
import { PI_LOADING } from "../../../src/lib/pi/market-words.js";
import type { PiMarketData, PiPrice, PiProduct, PiRecipe } from "../../../src/lib/pi/types.js";
import { marketView } from "../../../src/lib/pi/views/market.js";

const AT = "2026-03-14T11:30:00.000Z";
const price = (over: Partial<PiPrice>): PiPrice => ({
  sell: null, buy: null, sellPercentile: null, buyPercentile: null,
  sellVolume: null, buyVolume: null, sellOrders: null, buyOrders: null, jitaAt: AT, ...over,
});
const product = (typeId: number, name: string, tier: PiProduct["tier"], recipe: PiRecipe | null, over: Partial<PiProduct> = {}): PiProduct =>
  ({ typeId, name, tier, volume: 0.19, recipe, planetTypeIds: [], price: null, ...over });
const takes = (...ids: number[]): PiRecipe => ({ cycleSeconds: 3600, outputQuantity: 5, inputs: ids.map((typeId) => ({ typeId, quantity: 40 })) });

const data: PiMarketData = {
  planetTypes: [{ typeId: 2016, name: "Barren" }, { typeId: 13, name: "Gas" }],
  buildings: {},
  pricesAsOf: AT,
  products: [
    product(2268, "Aqueous Liquids", 0, null, { volume: 0.005, planetTypeIds: [13, 2016] }),
    product(3645, "Water", 1, { cycleSeconds: 1800, outputQuantity: 20, inputs: [{ typeId: 2268, quantity: 3000 }] }, {
      price: price({
        sell: 450, buy: 400, sellPercentile: 455, buyPercentile: 395,
        sellVolume: 1_200_000, sellOrders: 48, buyVolume: 850_000, buyOrders: 1,
      }),
    }),
    product(9832, "Coolant", 2, takes(3645)),
    product(9838, "Superconductors", 2, takes(3645)),
  ],
};
const of = (name: string) => marketView(data).tiers.flatMap((t) => t.products).find((p) => p.name === name)!;
const fact = (name: string, label: string) => of(name).facts.find((f) => f.label === label)?.value;

describe("the market view", () => {
  it("lists the products by tier, with when the prices are from", () => {
    const view = marketView(data);
    expect(view.pricesAt).toBe(AT);
    expect(view.empty).toBeNull();
    expect(view.tiers.map((t) => t.label)).toEqual(["Raw", "Processed", "Refined", "Specialized", "Advanced"]);
    expect(view.tiers.map((t) => t.products.map((p) => p.name))).toEqual(
      [["Aqueous Liquids"], ["Water"], ["Coolant", "Superconductors"], [], []]);
  });

  it("words a product as the page does", () => {
    expect(of("Water")).toMatchObject({ typeId: 3645, sell: "450 ISK", buy: "400 ISK", split: "425 ISK" });
    expect(of("Water").figures).toEqual([
      { label: "Sell", value: "450.00 ISK" }, { label: "Buy", value: "400.00 ISK" }, { label: "Spread", value: "11.1%" },
      { label: "5% sell", value: "455.00 ISK" }, { label: "5% buy", value: "395.00 ISK" },
    ]);
    expect(of("Water").facts).toEqual([
      { label: "On market", value: "1.2M units for sale (48 orders) · 850k units wanted (1 order)" },
      { label: "Made from", value: "Aqueous Liquids ×3,000 → 20 per 30 min" },
      { label: "Used in", value: "Coolant, Superconductors" },
      { label: "Volume", value: "0.19 m³ per unit" },
    ]);
  });

  it("says where a raw resource is found, and that an end product feeds nothing", () => {
    expect(fact("Aqueous Liquids", "Found on")).toBe("Barren, Gas");
    expect(fact("Aqueous Liquids", "Made from")).toBeUndefined();
    expect(fact("Coolant", "Used in")).toBe("nothing — a final product");
  });

  it("shows dashes for a product without a price", () => {
    expect(of("Coolant")).toMatchObject({ sell: "—", buy: "—", split: "—" });
    expect(of("Coolant").figures.map((f) => f.value)).toEqual(["—", "—", "—", "—", "—"]);
    expect(fact("Coolant", "On market")).toBe("—");
  });

  it("is the page's sentence while the game data is missing", () => {
    expect(marketView({ products: [], planetTypes: [], buildings: {}, pricesAsOf: null })).toEqual({ pricesAt: null, empty: PI_LOADING, tiers: [] });
  });
});
