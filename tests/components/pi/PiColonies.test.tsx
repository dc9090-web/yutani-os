import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { PiColonies } from "../../../src/app/pi/PiColonies.js";
import type { Colony, ColonyCharacter, PiColoniesData } from "../../../src/lib/pi/colonies/types.js";
import { colony, emptyExtractor, extractor, HOUR, iso } from "../../pi/colonies/fixtures.js";
import { marketData, PA, PB, PRODUCTS, RA, withPrices, XAB } from "../../pi/planner/fixtures.js";
import { bodyRows, cell, nameOfRow } from "./support.js";

const NOW = Date.parse("2026-12-24T12:00:00Z");

/** Raw A has no price. */
const PRICES = { [PA]: { sell: 450, buy: 400 }, [PB]: { sell: 450, buy: 390 }, [XAB]: { sell: 11_700, buy: 11_000 } };
const priced = (over = {}) => marketData(withPrices(PRODUCTS, { ...PRICES, ...over }));

const character = (id: number, name: string, over: Partial<ColonyCharacter> = {}): ColonyCharacter =>
  ({ id, name, planets: 6, hasScope: true, checkedAt: iso(NOW - 10 * 60_000), ...over });
const characters = [character(1, "Ann"), character(2, "Bob", { planets: 5 }), character(3, "Cy", { planets: 1, hasScope: false, checkedAt: null })];

/** 33 of its 36 cycles are done; it ends in 5 hours. */
const extraction: Colony = colony({ planetName: "Tama IV", security: 0.3, lastUpdate: iso(NOW - 67 * HOUR), extractors: [extractor(RA, NOW - 67 * HOUR)] });
/** Uses 1,920 of each input a day: Processed A lasted 12 hours, Processed B lasts 24. */
const factory: Colony = colony({
  characterId: 2, characterName: "Bob", planetId: 200, planetName: "Jita V", planetType: "Lava", lastUpdate: iso(NOW - 14 * HOUR),
  factories: [{ outputTypeId: XAB, count: 2 }], stock: [{ typeId: PA, amount: 960 }, { typeId: PB, amount: 1920 }],
});

const show = (colonies: Colony[] = [extraction, factory], market = priced(), data: Partial<PiColoniesData> = {}) =>
  render(<PiColonies data={{ characters, colonies, ...data }} market={market} now={NOW} />);
const rows = () => bodyRows(screen.getByRole("table", { name: "Your colonies" }));
const figure = (label: string) => screen.getByText(label, { selector: "dt" }).parentElement!;
const open = (planet: string) => fireEvent.click(screen.getByRole("button", { name: planet }));

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
afterEach(() => { vi.useRealTimers(); });

describe("PiColonies", () => {
  it("lists the colonies in the order they need the owner", () => {
    show();
    expect(rows().map(nameOfRow)).toEqual(["Jita V", "Tama IV"]);
    const [first, second] = rows();
    expect(cell(first!, "Needs you")).toBe("Inputs ran out 2 h ago");
    expect(first!.querySelector(".pi-attention-expired")).toHaveTextContent("Inputs ran out 2 h ago");
    expect(cell(first!, "Character")).toBe("Bob");
    expect(cell(first!, "Type")).toBe("Lava");
    expect(cell(first!, "Level")).toBe("4");
    expect(cell(first!, "Extracting")).toBe("—");
    expect(cell(first!, "Making")).toBe("Refined AB");
    expect(cell(first!, "ISK a day")).toBe("912k");
    expect(cell(first!, "Seen in game")).toBe("14 h ago");
    expect(second!.querySelector(".pi-attention-soon")).toHaveTextContent("Extractor ends in 5 h");
    expect(second!.querySelector(".sec-low")).toHaveTextContent("0.3");
    expect(cell(second!, "Extracting")).toBe("Raw A");
  });

  it("sums up slots, the next colony and the estimate", () => {
    show([extraction, factory], priced({ [RA]: { sell: 5, buy: 0.0001 } }));
    expect(figure("Colonies")).toHaveTextContent("2 of 12");
    expect(figure("Next")).toHaveTextContent("Bob · Jita V · Inputs ran out 2 h ago");
    expect(figure("Estimated ISK a day")).toHaveTextContent(/912k\s*before customs tax and fees$/);
  });

  it("shows a dash, not zero, for goods without a price, and says the total leaves them out", () => {
    show();
    expect(cell(rows()[1]!, "ISK a day")).toBe("—");
    expect(figure("Estimated ISK a day")).toHaveTextContent(/912k\s*before customs tax and fees · some goods have no price$/);
  });

  it("does not estimate a total when nothing the colonies make has a price", () => {
    show([extraction]);
    expect(figure("Estimated ISK a day")).toHaveTextContent(/^Estimated ISK a day\s*—\s*before customs tax and fees · some goods have no price$/);
  });

  it("shows a dash, never a loss, when the export has no price but the imports do", () => {
    show([factory], priced({ [XAB]: { sell: 11_700, buy: null } }));
    expect(cell(rows()[0]!, "ISK a day")).toBe("—");
    expect(figure("Estimated ISK a day")).toHaveTextContent(/—\s*before customs tax and fees · some goods have no price$/);
    expect(screen.queryByText("* leaves out goods with no price")).toBeNull();
  });

  it("marks a figure that leaves out an import without a price", () => {
    show([factory], priced({ [PB]: { sell: null, buy: 390 } }));
    expect(cell(rows()[0]!, "ISK a day")).toBe("1.78M*");
    expect(screen.getByText("* leaves out goods with no price")).toBeInTheDocument();
  });

  it("says under the table what the figures leave out", () => {
    show();
    expect(screen.getByText("ISK a day is before customs tax and fees.")).toBeInTheDocument();
    expect(screen.queryByText("* leaves out goods with no price")).toBeNull();
  });

  it("gives each character's slots and last check, and asks those without the scope to log in", () => {
    show();
    const lines = within(screen.getByRole("list", { name: "Characters" })).getAllByRole("listitem").map((li) => li.textContent);
    expect(lines).toEqual(["Ann · 1 of 6 colonies · checked 10 m ago", "Bob · 1 of 5 colonies · checked 10 m ago", "Cy · 0 of 1 colonies · not checked yet"]);
    expect(screen.getByText("1 character needs to log in again so PI can read their colonies: Cy.")).toBeInTheDocument();
  });

  it("opens an extraction planet: heads, rate, total, share so far and end time", () => {
    show();
    open("Tama IV");
    const panel = screen.getByRole("region", { name: "Ann: Tama IV" });
    // Cycles 34 to 36 are still to come.
    expect(panel).toHaveTextContent("Raw A · 5 heads · 2.4k an hour · 171k in all · 95% extracted so far · ends 2026-12-24 17:00 UTC");
    expect(within(panel).getByRole("heading", { name: "Stock as of 2 days ago" })).toBeInTheDocument();
    expect(panel).toHaveTextContent("No price for Raw A");
    open("Tama IV");
    expect(screen.queryByRole("region", { name: "Ann: Tama IV" })).toBeNull();
  });

  it("opens a factory planet: share of full rate, imports with run-out, exports with value, stock", () => {
    show();
    open("Jita V");
    const panel = screen.getByRole("region", { name: "Bob: Jita V" });
    expect(panel).toHaveTextContent("2 × Refined AB · 100% of full rate");
    expect(panel).toHaveTextContent("Processed A · 1.9k a day · 960 in stock · ran out 2 h ago");
    expect(panel).toHaveTextContent("Processed B · 1.9k a day · 1.9k in stock · runs out in 10 h");
    expect(panel).toHaveTextContent("Refined AB · 240 a day · 2.64M ISK at Jita buy");
    const stock = within(panel).getByRole("heading", { name: "Stock as of 14 h ago" }).parentElement!;
    expect(stock).toHaveTextContent("Processed A · 960");
  });

  it("keeps apart two characters' colonies on one planet", () => {
    show([extraction, { ...extraction, characterId: 2, characterName: "Bob" }]);
    fireEvent.click(screen.getAllByRole("button", { name: "Tama IV" })[1]!);
    expect(screen.getByRole("region", { name: "Bob: Tama IV" })).toBeInTheDocument();
    expect(rows().filter((r) => r.hasAttribute("data-selected"))).toHaveLength(1);
  });

  it("words an extractor without a program, one too short to pay out, and an unknown recipe", () => {
    const short = extractor(RA, NOW - HOUR, { expiryAt: iso(NOW) });
    show([
      colony({ extractors: [emptyExtractor, short] }),
      colony({ planetId: 101, planetName: "Jita II", factories: [{ outputTypeId: null, count: 3 }] }),
      colony({ planetId: 102, planetName: "Jita III" }),
    ]);
    expect(rows().map((r) => cell(r, "Needs you"))).toEqual(["Extractor has no program", "Recipe not known", "Nothing running"]);
    expect(rows().map((r) => cell(r, "ISK a day"))).toEqual(["—", "—", "—"]);
    expect(rows()[1]!.querySelector(".pi-attention-idle")).not.toBeNull();
    open("Jita I");
    expect(screen.getByRole("region", { name: "Ann: Jita I" })).toHaveTextContent("No program");
    expect(screen.getByRole("region", { name: "Ann: Jita I" })).toHaveTextContent("0 in all · — extracted so far · ended 2026-12-24 12:00 UTC");
    open("Jita II");
    expect(screen.getByRole("region", { name: "Ann: Jita II" })).toHaveTextContent("3 with an unknown recipe");
  });

  it("has no next colony when none is running", () => {
    show([colony()]);
    expect(figure("Next")).toHaveTextContent(/^Next\s*—$/);
  });

  it("without colonies shows the card and the characters, not the table", () => {
    show([]);
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("No colonies yet. When a character sets one up in game, it appears here within about half an hour.")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(figure("Colonies")).toHaveTextContent("0 of 12");
    expect(figure("Estimated ISK a day")).toHaveTextContent(/—\s*before customs tax and fees$/);
  });

  it("turns from ends to ended as the minutes pass", () => {
    show([{ ...extraction, extractors: [extractor(RA, NOW - 72 * HOUR + 30_000)] }]);
    expect(cell(rows()[0]!, "Needs you")).toBe("Extractor ends in 0 m");
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(cell(rows()[0]!, "Needs you")).toBe("Extractor ended 0 m ago");
    expect(rows()[0]!.querySelector(".pi-attention-expired")).not.toBeNull();
  });

  it("paints first with the server's moment, whatever the clock says", () => {
    vi.setSystemTime(NOW + 6 * HOUR);
    const html = renderToString(<PiColonies data={{ characters, colonies: [extraction] }} market={priced()} now={NOW} />);
    expect(html).toContain("Extractor ends in 5 h");
    show([extraction]);
    expect(cell(rows()[0]!, "Needs you")).toBe("Extractor ended 1 h ago");
  });
});
