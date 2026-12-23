import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { PiPlanner } from "../../src/app/pi/PiPlanner.js";
import { SetupPanel } from "../../src/app/pi/SetupPanel.js";
import { buildingCount, indexProducts } from "../../src/lib/pi/planner/fit.js";
import { DEFAULT_SETTINGS } from "../../src/lib/pi/planner/settings.js";
import { buildTables } from "../../src/lib/pi/planner/view.js";
import type { PiObservations, PiPrice, PlannerCharacter } from "../../src/lib/pi/types.js";
import { BARREN_TYPE, copyButton, GAS, lastTemplate, stubClipboard, templateMarket, TEMPERATE } from "./pi/support.js";
import { marketData, PA, PB, PC, PRODUCTS, SP2, withPrices, XAB, XAC } from "../pi/planner/fixtures.js";

const characters: PlannerCharacter[] = [
  { id: 1, name: "Alice", ccLevel: 5, planets: 6, customsCodeExpertise: 5, accounting: 5, brokerRelations: 5 },
  { id: 2, name: "Bob", ccLevel: 5, planets: 5, customsCodeExpertise: 4, accounting: 4, brokerRelations: 4 },
  { id: 3, name: "Cara", ccLevel: 1, planets: 2, customsCodeExpertise: 0, accounting: 0, brokerRelations: 0 },
];
const PRICES: Record<number, Partial<PiPrice>> = {
  [PA]: { sellPercentile: 450, buyPercentile: 400 },
  [PB]: { sellPercentile: 450, buyPercentile: 400 },
  [PC]: { sellPercentile: 450, buyPercentile: 400 },
  [XAB]: { sellPercentile: 11_700, buyPercentile: 11_000 },
  [XAC]: { sellPercentile: 11_000, buyPercentile: 10_000 },
  [SP2]: { sellPercentile: 62_000, buyPercentile: 60_000 },
};
const priced = (over: Record<number, Partial<PiPrice>> = {}) => marketData(withPrices(PRODUCTS, { ...PRICES, ...over }));
const market = priced();

const KEY = "pi.planner";
/** The tests of the systems have a map: see `pi/`. */
const noMap = { systems: [], observations: { planets: [], resources: [] } as PiObservations, coloniesPerDay: null };
const show = (data = market) => render(<PiPlanner market={data} characters={characters} {...noMap} />);
const setups = () => screen.getByRole("table", { name: "What to make" });
const chains = () => screen.getByRole("table", { name: "Make it all yourself" });
const bodyRows = (table: HTMLElement) => within(table).getAllByRole("row").slice(1);
const panel = () => screen.queryByRole("region", { name: /^(Extract|Factory|Make it all yourself): / });
const stored = () => JSON.parse(localStorage.getItem(KEY)!) as Record<string, unknown>;
const profitOf = (row: HTMLElement) => row.querySelector('[data-label="Profit"]')!.textContent;

/** "−1.2M" → −1.2, "860k" → 0.86. */
function millions(text: string): number {
  const [, minus, figure, unit] = /^(−?)([\d.]+)([kM]?)$/.exec(text)!;
  return (minus ? -1 : 1) * Number(figure) * { M: 1, k: 1e-3, "": 1e-6 }[unit as "M"];
}

beforeEach(() => localStorage.clear());

describe("PiPlanner", () => {
  it("sums up the default selection and its seller", () => {
    show();
    expect(screen.getByText(/^2 characters/)).toHaveTextContent(
      "2 characters · 11 planets · seller Alice (sales tax 3.375%, broker 1.5%) · command centre level 5 · high-sec customs 15% for Alice",
    );
    expect(screen.getByRole("checkbox", { name: /^Alice/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /^Cara/ })).not.toBeChecked();
    expect(screen.getByRole("option", { name: "Lowest fees (Alice)" })).toBeInTheDocument();
  });

  it("lists the most profitable setup first and marks what rests on the assumed rate", () => {
    show();
    const rows = bodyRows(setups());
    expect(rows).toHaveLength(8);
    expect(rows[0]).toHaveTextContent("Factory");
    expect(rows[0]).toHaveTextContent("Refined AB");
    expect(rows[0]).toHaveTextContent("processed → refined");
    expect(rows[0]).toHaveTextContent("24,077 m³ in · 5,940 m³ out");
    expect(profitOf(rows[0]!)).toBe("4.93M");
    const extraction = rows.find((r) => /Extract.*Processed A/.test(r.textContent!))!;
    expect(extraction).toHaveTextContent("Barren");
    expect(profitOf(extraction)).toBe("1.33M*");
    expect(extraction).not.toHaveTextContent("m³ in");
    expect(within(setups().parentElement!).getByText("* rests on the assumed extraction rate")).toBeInTheDocument();
    expect(screen.queryByText(/left out/)).toBeNull();
  });

  it("re-ranks when selling switches to orders, and remembers it", () => {
    show();
    fireEvent.click(screen.getByRole("radio", { name: "Orders" }));
    expect(profitOf(bodyRows(setups())[0]!)).toBe("8.11M");
    expect(stored().selling).toBe("orders");
  });

  it("sorts by a clicked numeric header, and the other way on a second click", () => {
    show();
    const header = (name: string) => within(setups()).getByRole("columnheader", { name });
    expect(header("Profit per day")).toHaveAttribute("aria-sort", "descending");
    fireEvent.click(within(setups()).getByRole("button", { name: "Setup cost" }));
    expect(header("Setup cost")).toHaveAttribute("aria-sort", "descending");
    expect(header("Profit per day")).not.toHaveAttribute("aria-sort");
    const costs = () => bodyRows(setups()).map((r) => millions(r.querySelector('[data-label="Setup cost"]')!.textContent!.replace("*", "")));
    const down = costs();
    expect(down).toEqual([...down].sort((a, b) => b - a));
    fireEvent.click(within(setups()).getByRole("button", { name: "Setup cost" }));
    expect(header("Setup cost")).toHaveAttribute("aria-sort", "ascending");
    expect(costs()).toEqual([...down].sort((a, b) => a - b));
  });

  /** Three more planet types yielding everything: 23 setups. */
  const crowded = (data = market) => ({
    ...data,
    planetTypes: [...data.planetTypes, ...[201, 202, 203].map((typeId) => ({ typeId, name: `Planet ${typeId}` }))],
    products: data.products.map((p) => (p.planetTypeIds.length ? { ...p, planetTypeIds: [...p.planetTypeIds, 201, 202, 203] } : p)),
  });

  it("sorts all setups, not just the 15 on show", () => {
    // Inputs this dear make the four factories, the only setups costing 13.29M, the last by profit.
    const dear = { sellPercentile: 2_000, buyPercentile: 400 };
    show(crowded(priced({ [PA]: dear, [PB]: dear, [PC]: dear, [XAB]: { sellPercentile: 20_000, buyPercentile: 11_000 }, [XAC]: { sellPercentile: 20_000, buyPercentile: 10_000 } })));
    const text = () => bodyRows(setups()).map((r) => r.textContent!);
    expect(text()).toHaveLength(15);
    expect(text().some((t) => t.includes("Factory"))).toBe(false);
    fireEvent.click(within(setups()).getByRole("button", { name: "Setup cost" }));
    expect(text()).toHaveLength(15);
    expect(text()[0]).toMatch(/^Factory.*13\.29MCopy$/);
  });

  it("shows the stock a factory needs and the margin, and sorts by them", () => {
    show();
    const cell = (row: HTMLElement, label: string) => row.querySelector(`[data-label="${label}"]`)!.textContent;
    const [first] = bodyRows(setups());
    expect(cell(first!, "Stock")).toBe("57.02M");
    // 4,933,500 of 29,040,000
    expect(cell(first!, "Margin")).toBe("17.0%");
    const extraction = bodyRows(setups()).find((r) => /Extract.*Processed A/.test(r.textContent!))!;
    expect(cell(extraction, "Stock")).toBe("—");
    expect(cell(extraction, "Margin")).toBe("86.6%");

    fireEvent.click(within(setups()).getByRole("button", { name: "Stock needed" }));
    const stocks = () => bodyRows(setups()).map((r) => cell(r, "Stock"));
    expect(stocks()).toEqual(["359.57M", "57.02M", "57.02M", "46.66M", "—", "—", "—", "—"]);
    fireEvent.click(within(setups()).getByRole("button", { name: "Stock needed" }));
    expect(stocks()).toEqual(["46.66M", "57.02M", "57.02M", "359.57M", "—", "—", "—", "—"]);
    fireEvent.click(within(setups()).getByRole("button", { name: "Margin" }));
    expect(cell(bodyRows(setups())[0]!, "Margin")).toBe("90.1%");
    expect(cell(bodyRows(setups()).at(-1)!, "Margin")).toBe("−50.5%");
  });

  it("marks what rests on the assumed rate beside the money", () => {
    show();
    const extraction = bodyRows(setups()).find((r) => /Extract.*Processed A/.test(r.textContent!))!;
    expect(extraction.querySelector(".pi-haul")).toHaveTextContent(/m³ out\*$/);
    expect(bodyRows(setups())[0]!.querySelector(".pi-haul")).toHaveTextContent(/m³ out$/);
  });

  it("says which planets can hold an advanced factory", () => {
    const products = market.products.map((p) => (p.typeId === SP2 ? { ...p, tier: 4 as const, recipe: { ...p.recipe!, inputs: [{ typeId: XAB, quantity: 6 }] } } : p));
    show({ ...market, products });
    const row = bodyRows(setups()).find((r) => r.textContent!.includes("Specialized"))!;
    expect(row.querySelector(".pi-from")).toHaveTextContent("specialized → advanced Barren or Temperate planet");
    expect(bodyRows(setups()).filter((r) => r.textContent!.includes("Barren or Temperate"))).toHaveLength(1);
  });

  it("spells out the price basis, the link allowance and the program length", () => {
    show();
    const notes = screen.getByRole("list", { name: "What every figure assumes" });
    expect(notes).toHaveTextContent("5% prices across all of The Forge");
    expect(notes).toHaveTextContent("Instant buys at the sell price and sells at the buy price; Orders buys at the buy price and sells at the sell price");
    expect(notes).toHaveTextContent("500 MW plus 15 MW per building, and 400 tf plus 20 tf per building");
    expect(notes).toHaveTextContent("3-day program");
    expect(notes).toHaveTextContent("Customs tax is charged on a fixed value per unit: raw 5, processed 400, refined 7,200, specialized 60,000, advanced 1,200,000 ISK. Exporting costs that value × the customs rate, importing half as much.");
    expect(notes).toHaveTextContent("With Instant, fees are the sales tax on what is sold. With Orders, they are the sales tax and broker fee on what is sold, plus the broker fee on what is bought.");
    expect(notes).toHaveTextContent("Extraction output is limited to what the planet's launchpad and storage hold for one reset.");
    expect(notes).toHaveTextContent("A factory's storage facilities are filled from the launchpad by hand.");
    expect(screen.getByLabelText(/^Low-sec extraction rate/)).toHaveAccessibleDescription("per head per hour at a 3-day program");
  });

  it("prices the panel from the other side of the book for orders, and says when the rate was scaled", () => {
    show();
    fireEvent.click(screen.getByRole("radio", { name: "Orders" }));
    fireEvent.click(bodyRows(setups())[0]!);
    expect(panel()).toHaveTextContent("21,120 Processed A at 400.00 ISK");
    expect(panel()).toHaveTextContent("2,640 Refined AB at 11,700.00 ISK");
    fireEvent.change(screen.getByLabelText("Reset every"), { target: { value: "14" } });
    fireEvent.click(bodyRows(setups()).find((r) => /Extract.*Processed A/.test(r.textContent!))!);
    expect(panel()).toHaveTextContent("611 per head per hour (14-day program, scaled from 1,500 at 3 days)");
  });

  it("keeps an extraction planet's output to what its launchpad and storage hold", () => {
    show();
    const open = () => fireEvent.click(bodyRows(setups()).find((r) => /Extract.*Processed A/.test(r.textContent!))!);
    open();
    fireEvent.change(screen.getByLabelText("Reset every"), { target: { value: "14" } });
    fireEvent.change(screen.getByLabelText(/^Low-sec extraction rate/), { target: { value: "20000" } });
    const text = panel()!.textContent!;
    const pads = Number(/(\d+) launchpads?/.exec(text)![1]);
    const storage = Number(/(\d+) storage/.exec(text)?.[1] ?? 0);
    const out = Number(/([\d,]+)\sm³\sout/.exec(text)![1]!.replaceAll(",", ""));
    expect(out).toBeGreaterThan(10_000);
    expect(out).toBeLessThanOrEqual(pads * 10_000 + storage * 12_000);
    expect(panel()).not.toHaveTextContent("more than the launchpad holds");
  });

  it("has no assumptions sentence in the panel when there is nothing assumed", () => {
    const setup = buildTables(market, [characters[0]!], characters[0]!, DEFAULT_SETTINGS).setups[0]!;
    const { container } = render(
      <SetupPanel setup={setup} index={indexProducts(market.products)} planetTypes={market.planetTypes} selling="instant" assumes="" onClose={() => {}} />,
    );
    expect(container.querySelector(".yo-muted")).toBeNull();
  });

  it("gives the tables explicit roles, which the phone layout would otherwise drop", () => {
    show();
    for (const table of [setups(), chains()]) {
      expect(table).toHaveAttribute("role", "table");
      for (const [tag, role] of [["thead", "rowgroup"], ["tbody", "rowgroup"], ["tr", "row"], ["th", "columnheader"], ["td", "cell"]]) {
        for (const el of table.querySelectorAll(tag!)) expect(el).toHaveAttribute("role", role);
      }
    }
  });

  it("shows 15 setups until asked for all", () => {
    show(crowded());
    expect(bodyRows(setups())).toHaveLength(15);
    fireEvent.click(screen.getByRole("button", { name: "Show all 23" }));
    expect(bodyRows(setups())).toHaveLength(23);
  });

  it("opens a factory's figures, which add up to the row's profit", () => {
    show();
    fireEvent.click(bodyRows(setups())[0]!);
    expect(panel()).toHaveTextContent("Factory: Refined AB (processed → refined)");
    expect(panel()).toHaveTextContent("22 Advanced Industry Facilities, 1 launchpad, 2 storage · setup 13.29M ISK");
    expect(panel()).toHaveTextContent("In per day: 21,120 Processed A at 450.00 ISK, 21,120 Processed B at 450.00 ISK");
    expect(panel()).toHaveTextContent("Out per day: 2,640 Refined AB at 11,000.00 ISK");
    expect(panel()).toHaveTextContent("Revenue 29.04M − inputs 19.01M − import tax 1.27M − export tax 2.85M − fees 0.98M = 4.93M per day");
    expect(panel()).toHaveTextContent("Hauling per reset: 24,077 m³ in · 5,940 m³ out");
    expect(panel()).toHaveTextContent("Working capital: 57.02M ISK");
    expect(panel()).toHaveTextContent("Assumes 15% high-sec customs tax (10% owner + 5% NPC for Alice).");
  });

  it("adds up for every row, to the last digit shown", () => {
    show();
    for (const row of bodyRows(setups())) {
      fireEvent.click(row);
      const line = within(panel()!).getByText(/^Revenue/).textContent!;
      const [, start, less, total] = /^Revenue (\S+)((?: − [a-z ]+ \S+)+) = (\S+) per day$/.exec(line)!;
      const parts = [...less!.matchAll(/ − [a-z ]+ (\S+)/g)].map((m) => millions(m[1]!));
      expect(parts.reduce((left, part) => left - part, millions(start!))).toBeCloseTo(millions(total!), 6);
      expect(Math.abs(millions(total!) - millions(profitOf(row)!.replace("*", "")))).toBeLessThanOrEqual(0.0051);
    }
  });

  it("opens an extraction planet's figures", () => {
    show();
    fireEvent.click(bodyRows(setups()).find((r) => /Extract.*Processed A/.test(r.textContent!))!);
    expect(panel()).toHaveTextContent("Extract: Processed A (Barren)");
    expect(panel()).toHaveTextContent("4 Basic Industry Facilities, 1 launchpad, 16 heads on 2 extractor units · setup");
    expect(panel()).not.toHaveTextContent("In per day");
    expect(panel()).not.toHaveTextContent("Working capital");
    expect(panel()).toHaveTextContent("Assumes 10% low-sec customs tax and 1,500 per head per hour (3-day program).");
  });

  it("opens from the keyboard's button and gives focus back on closing", () => {
    show();
    const button = within(bodyRows(setups())[0]!).getByRole("button", { name: "Refined AB" });
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    const close = within(panel()!).getByRole("button", { name: "Close panel" });
    close.focus();
    fireEvent.click(close);
    expect(panel()).toBeNull();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(panel()).toBeNull();
  });

  it.each([{ width: 390, target: "Factory: Refined AB" }, { width: 1440, target: "Refined AB" }])(
    "scrolls to the panel where it is in the page, and keeps the row clear of it where it is docked ($width px)", ({ width, target }) => {
      const scrolled: (string | null)[] = [];
      vi.stubGlobal("matchMedia", (query: string) => ({ matches: width >= Number(/min-width: (\d+)px/.exec(query)![1]) }));
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function scroll(this: Element) { scrolled.push(this.textContent); };
      try {
        show();
        fireEvent.click(bodyRows(setups())[0]!);
        expect(scrolled).toHaveLength(1);
        expect(scrolled[0]!.startsWith(target)).toBe(true);
      } finally {
        Element.prototype.scrollIntoView = original;
        vi.unstubAllGlobals();
      }
    });

  it("ranks the self-supplied chains and opens their stages", () => {
    show();
    const rows = bodyRows(chains());
    expect(rows).toHaveLength(3);
    const row = rows.find((r) => r.textContent!.includes("Refined AC"))!;
    expect(row.querySelector('[data-label="Planets"]')!.textContent).toMatch(/^\d+\.\d\*$/);
    fireEvent.click(row);
    expect(panel()).toHaveTextContent("Make it all yourself: Refined AC");
    const stages = within(panel()!).getAllByRole("listitem").map((li) => li.textContent);
    expect(stages[0]).toMatch(/^1\.0 planets making Refined AC in a high-sec factory/);
    expect(stages[1]).toMatch(/^\d+\.\d planets extracting Processed A on Barren/);
    expect(stages[2]).toMatch(/^\d+\.\d planets extracting Processed C on Gas/);
    expect(panel()).toHaveTextContent("Out per day: 2,640 Refined AC at 10,000.00 ISK");
    expect(panel()).toHaveTextContent(/Revenue .* − customs .* − fees .* = .* per day/);
    // One panel at a time.
    fireEvent.click(bodyRows(setups())[0]!);
    expect(panel()).toHaveTextContent("Factory: Refined AB");
  });

  it("asks for a character when none is ticked", () => {
    show();
    fireEvent.click(screen.getByRole("checkbox", { name: /^Alice/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /^Bob/ }));
    expect(screen.getByText("Select at least one character to rank setups.")).toBeInTheDocument();
    expect(screen.queryAllByRole("table")).toHaveLength(0);
    expect(stored().characterIds).toEqual([]);
  });

  it("explains why nobody is selected by default", () => {
    render(<PiPlanner market={market} characters={[characters[2]!]} {...noMap} />);
    expect(screen.getByText("No character has Command Center Upgrades IV or higher yet. Tick a character to plan for them.")).toBeInTheDocument();
    expect(screen.queryByText("Select at least one character to rank setups.")).toBeNull();
    const cara = screen.getByRole("checkbox", { name: /^Cara/ });
    fireEvent.click(cara);
    expect(setups()).toBeInTheDocument();
    expect(screen.getByText(/^1 character ·/)).toHaveTextContent("command centre level 1");
    fireEvent.click(cara);
    expect(screen.getByText("Select at least one character to rank setups.")).toBeInTheDocument();
    expect(screen.queryByText(/^No character has/)).toBeNull();
  });

  it("closes the panel on a reset to the defaults", () => {
    show();
    fireEvent.click(bodyRows(setups())[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Reset to defaults" }));
    expect(panel()).toBeNull();
  });

  it("leaves no empty footer under an empty table", () => {
    render(<PiPlanner market={market} characters={[{ ...characters[2]!, ccLevel: 0 }]} {...noMap} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /^Cara/ }));
    expect(screen.getByText("No setup fits the command centre.")).toBeInTheDocument();
    expect(screen.getByText("No product can be made and priced this way.")).toBeInTheDocument();
    expect(document.querySelector(".pi-foot")).toBeNull();
  });

  it("closes the panel for good when nobody is left", () => {
    show();
    fireEvent.click(bodyRows(setups())[0]!);
    fireEvent.click(screen.getByRole("checkbox", { name: /^Alice/ }));
    expect(panel()).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /^Bob/ }));
    expect(panel()).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /^Alice/ }));
    expect(panel()).toBeNull();
  });

  it("changes the seller", () => {
    show();
    fireEvent.change(screen.getByRole("combobox", { name: "Seller" }), { target: { value: "2" } });
    expect(screen.getByText(/^2 characters/)).toHaveTextContent("seller Bob (sales tax 4.2%, broker 1.8%)");
    expect(stored().sellerId).toBe(2);
  });

  it("reads percentages as percentages", () => {
    show();
    fireEvent.change(screen.getByLabelText(/^High-sec owner tax/), { target: { value: "5" } });
    expect(stored().highsecOwnerTax).toBeCloseTo(0.05, 12);
    expect(screen.getByText(/^2 characters/)).toHaveTextContent("high-sec customs 10% for Alice");
  });

  it.each(["", "0", "99", "-1"])("keeps the last valid setting while a field holds %j", (value) => {
    show();
    const reset = screen.getByLabelText("Reset every");
    fireEvent.change(reset, { target: { value: "7" } });
    const summary = bodyRows(setups())[0]!.textContent;
    fireEvent.change(reset, { target: { value } });
    expect(reset).toHaveAttribute("aria-invalid", "true");
    expect(stored().resetDays).toBe(7);
    expect(bodyRows(setups())[0]!.textContent).toBe(summary);
    fireEvent.click(screen.getByRole("button", { name: "Reset to defaults" }));
    expect(screen.getByLabelText("Reset every")).toHaveValue(3);
    expect(screen.getByLabelText("Reset every")).not.toHaveAttribute("aria-invalid");
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it.each(["{broken", '{"resetDays":99,"lowsecTax":-3,"sellerId":424242}'])("falls back to the defaults for %s", (raw) => {
    localStorage.setItem(KEY, raw);
    show();
    expect(screen.getByLabelText("Reset every")).toHaveValue(3);
    expect(screen.getByLabelText(/^Low-sec customs tax/)).toHaveValue(10);
    expect(screen.getByRole("combobox", { name: "Seller" })).toHaveValue("");
    expect(screen.getByText(/^2 characters/)).toHaveTextContent("seller Alice");
    expect(profitOf(bodyRows(setups())[0]!)).toBe("4.93M");
  });

  it.each(["", "0", "13", "2.5"])("searches as far as the last valid distance while the field holds %j", (value) => {
    show();
    const within = screen.getByLabelText("Search within");
    expect(within).toHaveValue(6);
    expect(within).toHaveAccessibleDescription("jumps of Jita");
    fireEvent.change(within, { target: { value: "8" } });
    fireEvent.change(within, { target: { value } });
    expect(within).toHaveAttribute("aria-invalid", "true");
    expect(stored().maxJumps).toBe(8);
  });

  it.each(["", "0", "0.05", "101"])("keeps the last valid market share cap while the field holds %j", (value) => {
    show();
    const cap = screen.getByLabelText("Market share cap");
    expect(cap).toHaveValue(5);
    fireEvent.change(cap, { target: { value: "0.1" } });
    expect(stored().shareCap).toBe(0.001);
    fireEvent.change(cap, { target: { value } });
    expect(cap).toHaveAttribute("aria-invalid", "true");
    expect(stored().shareCap).toBe(0.001);
  });

  it("switches where the factories get their inputs, which leaves the tables alone", () => {
    show();
    const before = setups().textContent;
    const inputs = within(screen.getByRole("radiogroup", { name: "Factory inputs" }));
    expect(inputs.getByRole("radio", { name: "Bought in Jita" })).toBeChecked();
    fireEvent.click(inputs.getByRole("radio", { name: "Own extraction only" }));
    expect(stored().inputs).toBe("own");
    expect(setups().textContent).toBe(before);
  });

  it("says which side of the order book the cap counts", () => {
    show();
    expect(screen.getByRole("list", { name: "What every figure assumes" })).toHaveTextContent(
      "With Instant, what it sells is measured against the units wanted and what it buys against the units for sale; with Orders, the other way round.",
    );
  });

  it("still lists setups that lose money", () => {
    show(priced({
      [PA]: { sellPercentile: 450, buyPercentile: 1 }, [PB]: { sellPercentile: 450, buyPercentile: 1 }, [PC]: { sellPercentile: 450, buyPercentile: 1 },
      [XAB]: { sellPercentile: 11_700, buyPercentile: 1 }, [XAC]: { sellPercentile: 11_000, buyPercentile: 1 }, [SP2]: { sellPercentile: 62_000, buyPercentile: 1 },
    }));
    const rows = bodyRows(setups());
    expect(rows).toHaveLength(8);
    for (const row of rows) {
      expect(profitOf(row)).toMatch(/^−[\d.]+[kM]?\*?$/);
      expect(row.querySelector(".yo-bad")).not.toBeNull();
    }
  });

  it("counts the setups left out for a missing price", () => {
    const { unmount } = show(priced({ [SP2]: {} }));
    expect(screen.getByText("2 setups left out: a price is missing")).toBeInTheDocument();
    expect(screen.getByText("1 product left out: a price is missing")).toBeInTheDocument();
    unmount();
    // Only selling Refined AC needs its buy price; Specialized costs its sell price.
    show(priced({ [XAC]: { sellPercentile: 11_000 } }));
    expect(screen.getByText("1 setup left out: a price is missing")).toBeInTheDocument();
  });

  it("applies stored settings after mount, while the server renders the defaults", () => {
    localStorage.setItem(KEY, '{"selling":"orders"}');
    const page = document.createElement("div");
    page.innerHTML = renderToString(<PiPlanner market={market} characters={characters} {...noMap} />);
    expect(within(page).getByRole("radio", { name: "Instant" })).toHaveAttribute("checked");
    expect(within(page).getByRole("radio", { name: "Orders" })).not.toHaveAttribute("checked");
    show();
    expect(screen.getByRole("radio", { name: "Orders" })).toBeChecked();
    expect(profitOf(bodyRows(setups())[0]!)).toBe("8.11M");
  });

  describe("the Copy template buttons", () => {
    const press = (row: HTMLElement) => act(async () => { fireEvent.click(copyButton(row)); });
    const choose = (typeId: number) => fireEvent.change(screen.getByRole("combobox", { name: "Factory planets" }), { target: { value: String(typeId) } });

    it("copies the very setup of each row, and leaves its panel closed", async () => {
      const writeText = stubClipboard();
      show(templateMarket);
      expect(within(setups()).getAllByRole("columnheader").at(-1)).toHaveTextContent("Template");
      const { setups: results } = buildTables(templateMarket, [characters[0]!, characters[1]!], characters[0]!, DEFAULT_SETTINGS);
      const rows = bodyRows(setups());
      expect(rows).toHaveLength(results.length);
      for (const [i, row] of rows.entries()) {
        const { spec, fit } = results[i]!;
        await press(row);
        expect(copyButton(row)).toHaveTextContent(/^Copied$/);
        const t = lastTemplate(writeText);
        expect(t.Cmt).toContain(` ${templateMarket.products.find((p) => p.typeId === spec.productId)!.name} · `);
        expect(copyButton(row)).toHaveAccessibleName(`Copy template: ${t.Cmt}`);
        expect(t.CmdCtrLv).toBe(5);
        expect(t.Pln).toBe(spec.planetTypeId ?? BARREN_TYPE);
        expect(t.P).toHaveLength(buildingCount(fit.buildings));
      }
      expect(writeText).toHaveBeenCalledTimes(rows.length);
      expect(panel()).toBeNull();
    });

    it("writes factories for the chosen planet type, and remembers it", async () => {
      const writeText = stubClipboard();
      show(templateMarket);
      expect(screen.getByRole("combobox", { name: "Factory planets" })).toHaveValue(String(BARREN_TYPE));
      choose(GAS);
      expect(stored().factoryPlanetTypeId).toBe(GAS);
      await press(bodyRows(setups())[0]!);
      expect(lastTemplate(writeText)).toMatchObject({ Cmt: "Yutani · Factory Refined AB · Gas · L5", Pln: GAS });
    });

    it("writes an advanced factory for Barren when the chosen type has no high-tech plant", async () => {
      const writeText = stubClipboard();
      const products = templateMarket.products.map((p) => (p.typeId === SP2 ? { ...p, tier: 4 as const, recipe: { ...p.recipe!, inputs: [{ typeId: XAB, quantity: 6 }] } } : p));
      show({ ...templateMarket, products });
      const row = () => bodyRows(setups()).find((r) => r.textContent!.includes("Specialized"))!;
      choose(GAS);
      await press(row());
      expect(lastTemplate(writeText).Pln).toBe(BARREN_TYPE);
      choose(TEMPERATE);
      await press(row());
      expect(lastTemplate(writeText).Pln).toBe(TEMPERATE);
    });

    it("says so when the planet type's buildings are unknown", async () => {
      const writeText = stubClipboard();
      show();
      const row = bodyRows(setups())[0]!;
      await press(row);
      expect(copyButton(row)).toHaveTextContent(/^Copy failed$/);
      expect(writeText).not.toHaveBeenCalled();
    });

    it("tells how to load one", () => {
      show(templateMarket);
      expect(within(setups().parentElement!).getByText(
        "Copy a template, then in EVE open the planet, Build, Open template, Import & Export, Load from clipboard. Place the command center first; place extractor heads and start programs yourself. Templates are a preview feature: turn them on in EVE under Settings, Feature Previews. These templates have not been loaded in the game yet.",
      )).toBeInTheDocument();
    });
  });

  it("shows only the loading card while the game data is missing", () => {
    show({ products: [], planetTypes: [], buildings: {}, pricesAsOf: null });
    expect(screen.getByText("PI game data is still loading. It arrives a few minutes after an update; reload shortly.")).toBeInTheDocument();
    expect(screen.queryAllByRole("heading")).toHaveLength(0);
  });
});
