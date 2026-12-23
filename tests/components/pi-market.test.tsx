import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { PiMarket } from "../../src/app/pi/PiMarket.js";
import { namesLackingScope } from "../../src/app/pi/lacking-scope.js";
import { ScopeNotice } from "../../src/app/pi/ScopeNotice.js";
import type { PiMarketData, PiPrice } from "../../src/lib/pi/types.js";
import { PLANETS_SCOPE } from "../../src/lib/auth/sso.js";

const BARREN = 2016, GAS = 13, TEMPERATE = 11;
const AQUEOUS = 2268, IONIC = 2309, ELECTROLYTES = 2390, WATER = 3645, COOLANT = 9832;

const jitaAt = "2026-12-20T14:05:00.000Z";
const price = (over: Partial<PiPrice>): PiPrice => ({
  sell: null, buy: null, sellPercentile: null, buyPercentile: null,
  sellVolume: null, buyVolume: null, sellOrders: null, buyOrders: null, jitaAt, ...over,
});

const data: PiMarketData = {
  products: [
    { typeId: AQUEOUS, name: "Aqueous Liquids", tier: 0, volume: 0.005, recipe: null, planetTypeIds: [TEMPERATE, BARREN], price: price({ sell: 0.3, buy: 0.1 }) },
    { typeId: IONIC, name: "Ionic Solutions", tier: 0, volume: 0.005, recipe: null, planetTypeIds: [GAS], price: price({ sell: 5, buy: 4 }) },
    { typeId: ELECTROLYTES, name: "Electrolytes", tier: 1, volume: 0.19, planetTypeIds: [], price: null,
      recipe: { cycleSeconds: 1800, outputQuantity: 20, inputs: [{ typeId: IONIC, quantity: 3000 }] } },
    { typeId: WATER, name: "Water", tier: 1, volume: 0.19, planetTypeIds: [], price: price({ sell: 437 }),
      recipe: { cycleSeconds: 1800, outputQuantity: 20, inputs: [{ typeId: AQUEOUS, quantity: 3000 }] } },
    { typeId: COOLANT, name: "Coolant", tier: 2, volume: 0.75, planetTypeIds: [],
      price: price({ sell: 11700, buy: 10900, sellPercentile: 11750, buyPercentile: 10850, sellVolume: 1_200_000, buyVolume: 3_400_000, sellOrders: 48, buyOrders: 1 }),
      recipe: { cycleSeconds: 3600, outputQuantity: 5, inputs: [{ typeId: ELECTROLYTES, quantity: 40 }, { typeId: WATER, quantity: 40 }] } },
  ],
  planetTypes: [{ typeId: BARREN, name: "Barren" }, { typeId: GAS, name: "Gas" }, { typeId: TEMPERATE, name: "Temperate" }],
  buildings: {},
  pricesAsOf: jitaAt,
};

const map = () => screen.getByRole("region", { name: "Products" });
const cell = (name: string) => within(map()).getByRole("button", { name: new RegExp(`^${name}`) });
const panel = () => screen.queryByRole("region", { name: /—/ });
const planet = (name: string) => screen.getByRole("button", { name });

beforeEach(() => localStorage.clear());

describe("PiMarket", () => {
  it("draws five columns and a button per product, with a dash for a missing price", () => {
    render(<PiMarket data={data} />);
    expect(screen.getAllByRole("heading").map((h) => h.textContent))
      .toEqual(["Raw", "Processed", "Refined", "Specialized", "Advanced"]);
    expect(within(map()).getAllByRole("button")).toHaveLength(5);
    expect(cell("Coolant")).toHaveTextContent("11.7k ISK");
    expect(cell("Electrolytes")).toHaveTextContent("—");
  });

  it("shows the decimals of a price of a few ISK", () => {
    render(<PiMarket data={data} />);
    expect(cell("Aqueous Liquids")).toHaveTextContent("0.30 ISK");
  });

  it("switches every cell to the chosen price; split needs both sides", () => {
    render(<PiMarket data={data} />);
    fireEvent.click(screen.getByRole("radio", { name: "Buy" }));
    expect(cell("Coolant")).toHaveTextContent("10.9k ISK");
    fireEvent.click(screen.getByRole("radio", { name: "Split" }));
    expect(cell("Coolant")).toHaveTextContent("11.3k ISK");
    expect(cell("Water")).toHaveTextContent("—");
    expect(localStorage.getItem("pi.priceMode")).toBe("split");
  });

  it("opens the panel for the selected product and marks its inputs and what it is used in", () => {
    render(<PiMarket data={data} />);
    expect(panel()).toBeNull();
    fireEvent.click(cell("Coolant"));
    expect(screen.getByRole("heading", { name: "Coolant — Refined" })).toBeInTheDocument();
    expect(cell("Coolant")).toHaveAttribute("data-selected");
    expect(cell("Electrolytes")).toHaveAttribute("data-relation", "input");
    expect(cell("Water")).toHaveAttribute("data-relation", "input");
    expect(cell("Aqueous Liquids")).not.toHaveAttribute("data-relation");

    expect(panel()).toHaveTextContent("Sell 11,700.00 ISK");
    expect(panel()).toHaveTextContent("Spread 6.8%");
    expect(panel()).toHaveTextContent("5% buy 10,850.00 ISK");
    expect(panel()).toHaveTextContent("On market: 1.2M units for sale (48 orders) · 3.4M units wanted (1 order)");
    expect(panel()).toHaveTextContent("Made from: Electrolytes ×40, Water ×40 → 5 per hour");
    expect(panel()).toHaveTextContent("Used in: nothing — a final product");
    expect(panel()).toHaveTextContent("0.75 m³ per unit");
    expect(screen.getByRole("link", { name: "Fuzzwork ↗" })).toHaveAttribute("href", "https://market.fuzzwork.co.uk/type/9832/");
  });

  it("clears the selection on a second click and on Escape", () => {
    render(<PiMarket data={data} />);
    fireEvent.click(cell("Coolant"));
    fireEvent.click(cell("Coolant"));
    expect(panel()).toBeNull();
    fireEvent.click(cell("Coolant"));
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(panel()).toBeNull();
    expect(cell("Coolant")).not.toHaveAttribute("data-selected");
  });

  it("selects a product by its name in the panel", () => {
    render(<PiMarket data={data} />);
    fireEvent.click(cell("Coolant"));
    fireEvent.click(within(panel()!).getByRole("button", { name: "Water" }));
    expect(screen.getByRole("heading", { name: "Water — Processed" })).toBeInTheDocument();
    expect(panel()).toHaveTextContent("→ 20 per 30 min");
    expect(panel()).toHaveTextContent("Spread —");
    expect(cell("Coolant")).toHaveAttribute("data-relation", "output");
  });

  it("moves focus to the panel heading after selecting from the panel, but not after selecting in the map", () => {
    render(<PiMarket data={data} />);
    fireEvent.click(cell("Coolant"));
    expect(screen.getByRole("heading", { name: "Coolant — Refined" })).not.toHaveFocus();
    fireEvent.click(within(panel()!).getByRole("button", { name: "Water" }));
    expect(screen.getByRole("heading", { name: "Water — Processed" })).toHaveFocus();
  });

  it("closes the panel with its button", () => {
    render(<PiMarket data={data} />);
    fireEvent.click(cell("Coolant"));
    fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
    expect(panel()).toBeNull();
    expect(cell("Coolant")).not.toHaveAttribute("data-selected");
  });

  it("returns focus to the selected product when closing the panel from inside it", () => {
    render(<PiMarket data={data} />);
    fireEvent.click(cell("Coolant"));
    fireEvent.click(within(panel()!).getByRole("button", { name: "Water" }));
    const close = screen.getByRole("button", { name: "Close panel" });
    close.focus();
    fireEvent.click(close);
    expect(cell("Water")).toHaveFocus();

    fireEvent.click(cell("Coolant"));
    fireEvent.click(within(panel()!).getByRole("button", { name: "Electrolytes" }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(cell("Electrolytes")).toHaveFocus();
  });

  it("leaves focus alone when Escape closes the panel from elsewhere", () => {
    render(<PiMarket data={data} />);
    fireEvent.click(cell("Coolant"));
    planet("Gas").focus();
    fireEvent.keyDown(planet("Gas"), { key: "Escape" });
    expect(panel()).toBeNull();
    expect(planet("Gas")).toHaveFocus();
  });

  it.each([{ width: 390, scrolls: 1 }, { width: 1440, scrolls: 0 }])(
    "scrolls the panel into view only where it is not docked ($width px)", ({ width, scrolls }) => {
      const scroll = vi.fn();
      vi.stubGlobal("matchMedia", (query: string) => ({ matches: width >= Number(/min-width: (\d+)px/.exec(query)![1]) }));
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = scroll;
      try {
        render(<PiMarket data={data} />);
        fireEvent.click(cell("Coolant"));
        expect(scroll).toHaveBeenCalledTimes(scrolls);
      } finally {
        Element.prototype.scrollIntoView = original;
        vi.unstubAllGlobals();
      }
    });

  it("renders the defaults on the server, whatever storage holds", () => {
    localStorage.setItem("pi.priceMode", "buy");
    const page = document.createElement("div");
    page.innerHTML = renderToString(<PiMarket data={data} />);
    expect(within(page).getByRole("radio", { name: "Sell" })).toHaveAttribute("checked");
    expect(within(page).getByRole("radio", { name: "Buy" })).not.toHaveAttribute("checked");
    expect(within(page).getByText(/^Jita prices/).textContent).toBe("Jita prices");
  });

  it("lists the planet types of a raw resource instead of a recipe", () => {
    render(<PiMarket data={data} />);
    fireEvent.click(cell("Aqueous Liquids"));
    expect(panel()).toHaveTextContent("Found on: Barren, Temperate");
    expect(panel()).toHaveTextContent("Used in: Water");
    expect(panel()).not.toHaveTextContent("Made from");
  });

  it("dims what the enabled planets cannot make, and keeps it clickable", () => {
    render(<PiMarket data={data} />);
    expect(document.querySelectorAll("[data-dim]")).toHaveLength(0);
    fireEvent.click(planet("Gas"));
    expect(planet("Gas")).toHaveAttribute("aria-pressed", "false");
    for (const name of ["Ionic Solutions", "Electrolytes", "Coolant"]) expect(cell(name)).toHaveAttribute("data-dim");
    expect(cell("Water")).not.toHaveAttribute("data-dim");
    expect(JSON.parse(localStorage.getItem("pi.planets")!)).toEqual([BARREN, TEMPERATE]);
    fireEvent.click(cell("Coolant"));
    expect(panel()).toBeInTheDocument();
  });

  it("says how old the prices are, or that there are none", () => {
    const { rerender } = render(<PiMarket data={data} />);
    expect(screen.getByText(/^Jita prices as of/)).toHaveTextContent(/\d\d:\d\d/);
    rerender(<PiMarket data={{ ...data, pricesAsOf: null }} />);
    expect(screen.getByText("No Jita prices yet")).toBeInTheDocument();
  });

  it("adds the date to the price time only when it is not today", () => {
    const today = new Date();
    const { rerender } = render(<PiMarket data={{ ...data, pricesAsOf: today.toISOString() }} />);
    expect(screen.getByText(/^Jita prices as of/)).toHaveTextContent(/as of \d\d:\d\d$/);
    rerender(<PiMarket data={{ ...data, pricesAsOf: new Date(today.getTime() - 3 * 86_400_000).toISOString() }} />);
    expect(screen.getByText(/^Jita prices as of/)).toHaveTextContent(/as of \d{1,2} \w+ \d{4}, \d\d:\d\d$/);
  });

  it("shows only the loading card while the game data is missing", () => {
    render(<PiMarket data={{ products: [], planetTypes: [], buildings: {}, pricesAsOf: null }} />);
    expect(screen.getByText("PI game data is still loading. It arrives a few minutes after an update; reload shortly.")).toBeInTheDocument();
    expect(screen.queryAllByRole("heading")).toHaveLength(0);
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it.each(["{not json", "{}", "null", '["11"]'])("falls back to the defaults when storage holds nonsense (%s)", (planets) => {
    localStorage.setItem("pi.priceMode", "nonsense");
    localStorage.setItem("pi.planets", planets);
    render(<PiMarket data={data} />);
    expect(screen.getByRole("radio", { name: "Sell" })).toBeChecked();
    for (const { name } of data.planetTypes) expect(planet(name)).toHaveAttribute("aria-pressed", "true");
  });

  it("applies the stored price mode and planets after mount, ignoring unknown planet ids", () => {
    localStorage.setItem("pi.priceMode", "buy");
    localStorage.setItem("pi.planets", JSON.stringify([GAS, 999]));
    render(<PiMarket data={data} />);
    expect(screen.getByRole("radio", { name: "Buy" })).toBeChecked();
    expect(cell("Coolant")).toHaveTextContent("10.9k ISK");
    expect(planet("Gas")).toHaveAttribute("aria-pressed", "true");
    expect(planet("Barren")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(planet("Barren"));
    expect(JSON.parse(localStorage.getItem("pi.planets")!)).toEqual([BARREN, GAS]);
  });
});

describe("namesLackingScope", () => {
  const able = { name: "Able", scopes: [PLANETS_SCOPE], tokenStatus: "ok" };
  const lacking = { name: "Lacking", scopes: ["esi-assets.read_assets.v1"], tokenStatus: "ok" };
  const rejected = { name: "Rejected", scopes: [PLANETS_SCOPE], tokenStatus: "needs_reauth" };

  it("names only the characters whose token lacks the scope", () => {
    expect(namesLackingScope([able, lacking, rejected], PLANETS_SCOPE)).toEqual(["Lacking"]);
    expect(namesLackingScope([able, rejected], PLANETS_SCOPE)).toEqual([]);
    expect(namesLackingScope([], PLANETS_SCOPE)).toEqual([]);
  });
});

describe("ScopeNotice", () => {
  it("lists every character that has to log in again, with the link", () => {
    render(<ScopeNotice names={["Alice", "Bob"]} />);
    expect(screen.getByText("2 characters need to log in again so PI can read their colonies: Alice, Bob.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log in with EVE" })).toHaveAttribute("href", "/auth/start");
  });
  it("uses the singular for one", () => {
    render(<ScopeNotice names={["Alice"]} />);
    expect(screen.getByText("1 character needs to log in again so PI can read their colonies: Alice.")).toBeInTheDocument();
  });
  it("renders nothing for none", () => {
    const { container } = render(<ScopeNotice names={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
