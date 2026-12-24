import { beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Warnings } from "../../../src/app/pi/PlanSection.js";
import { planWarningLines } from "../../../src/lib/pi/planner/words.js";
import { indexProducts } from "../../../src/lib/pi/planner/fit.js";
import type { PlanWarning } from "../../../src/lib/pi/planner/plan.js";
import { DEFAULT_SETTINGS } from "../../../src/lib/pi/planner/settings.js";
import { lowsecSystem, PLANET_AB, plannerCharacter, PRODUCTS, RA, RB, SP2, XAB, XAC } from "../../pi/planner/fixtures.js";
import { BARREN_TYPE, cell, copyButton, lastTemplate, marketWith, NO_OBSERVATIONS, show, stubClipboard, stubSettings, templateMarket } from "./support.js";

const section = () => screen.getByRole("region", { name: "The plan" });
const block = (name: string) => within(section()).getByRole("table", { name });
const slots = (name = "Alice") => within(block(name)).getAllByRole("row").slice(1);
const text = (name?: string) => slots(name).map((r) => r.textContent);
const total = (label: string) => within(section()).getByText(label, { selector: "dt" }).nextElementSibling!.textContent!;
const warnings = () => within(within(section()).getByRole("list", { name: "Warnings" })).getAllByRole("listitem").map((li) => li.textContent);
const panel = () => screen.queryByRole("region", { name: /^(Extract|Factory): / });
const store = (settings: object) => ({ savedSettings: { ...DEFAULT_SETTINGS, ...settings } });
const million = (t: string) => Number(/^([\d.]+)M\*?$/.exec(t)![1]);
/** The hauling of a row in m³, in and out. */
const haul = (row: HTMLElement) => {
  const t = row.querySelector(".pi-haul")!.textContent!;
  const side = (name: string) => Number((new RegExp(`([\\d,]+)\\sm³\\s${name}`).exec(t)?.[1] ?? "0").replaceAll(",", ""));
  return { in: side("in"), out: side("out") };
};

/** Refined goods sell so little that one factory of each fills the default cap. */
const thin = () => marketWith({ [XAB]: { buyVolume: 200_000 }, [XAC]: { buyVolume: 200_000 }, [SP2]: { buyVolume: 0 } });
/** Enough planets of one system for a whole refined chain. */
const wide = { map: [{ ...lowsecSystem(8, Array<number>(14).fill(PLANET_AB)), name: "Wide" }], characters: [plannerCharacter(1, "Alice", { planets: 16 })] };

beforeEach(() => {
  localStorage.clear();
  stubSettings();
});

describe("PlanSection", () => {
  it("gives every slot a row and adds them up", () => {
    show({ data: thin() });
    const rows = slots();
    expect(rows).toHaveLength(5);
    expect(section()).toHaveTextContent("5 of 5 planets used");
    const sum = (of: (row: HTMLElement) => number) => rows.reduce((n, r) => n + of(r), 0);
    expect(Math.abs(million(total("Profit per day")) - sum((r) => million(cell(r, "Profit")!)))).toBeLessThan(0.03);
    expect(Math.abs(million(total("Profit per month")) - 30 * million(total("Profit per day")))).toBeLessThan(0.2);
    const [, into, out] = /^([\d,]+)\sm³\sin\s· ([\d,]+)\sm³\sout\*$/.exec(total("Hauling per reset"))!.map((t) => Number(t.replaceAll(",", "")));
    expect(Math.abs(into! - sum((r) => haul(r).in))).toBeLessThanOrEqual(3);
    expect(Math.abs(out! - sum((r) => haul(r).out))).toBeLessThanOrEqual(3);
    expect(total("Setup cost, once")).toMatch(/M\*$/);
    expect(total("Working capital")).toMatch(/M$/);
  });

  it("says what the colonies make now, when there are any", () => {
    const { unmount } = show({ coloniesPerDay: { perDay: 4_930_000, someUnpriced: false } });
    expect(within(section()).getByText("Your colonies now make about 4.93M a day, before customs tax and fees.")).toBeInTheDocument();
    unmount();
    show({ coloniesPerDay: null });
    expect(section()).not.toHaveTextContent("Your colonies");
  });

  it.each([
    [4_930_000, "4.93M"],
    [null, "—"],
  ])("says that some goods have no price, with %s a day", (perDay, figure) => {
    show({ coloniesPerDay: { perDay, someUnpriced: true } });
    expect(within(section()).getByText(`Your colonies now make about ${figure} a day, before customs tax and fees. Some goods have no price.`)).toBeInTheDocument();
  });

  it("says where each planet is", () => {
    show({ data: thin() });
    expect(text()[0]).toMatch(/^Factory.*Any high-sec planet/);
    const places = slots().map((r) => r.querySelector(".pi-from")!.textContent);
    expect(places).toEqual(expect.arrayContaining(["Rich I", "Rich III", "Rich IV"]));
    expect(new Set(places.filter((p) => p!.startsWith("Rich"))).size).toBe(3);
  });

  it("names the planets that can hold an advanced factory", () => {
    const data = marketWith();
    const products = data.products.map((p) => (p.typeId === SP2 ? {
      ...p, tier: 4 as const, recipe: { ...p.recipe!, inputs: [{ typeId: XAB, quantity: 1 }] }, price: { ...p.price!, buyPercentile: 9_000_000 },
    } : p));
    show({ data: { ...data, products } });
    expect(text()[0]).toContain("Any high-sec Barren or Temperate planet");
  });

  it("follows the systems in use", () => {
    show({ data: thin() });
    fireEvent.click(screen.getByRole("checkbox", { name: "Use Poor" }));
    expect(text().join()).toContain("Poor I");
    expect(text().join()).not.toContain("Rich");
  });

  it("lists empty slots and says why", () => {
    show({ data: thin(), characters: [plannerCharacter(1, "Alice", { planets: 9 })] });
    expect(slots()).toHaveLength(9);
    const empty = text().filter((t) => t === "Empty");
    expect(empty.length).toBeGreaterThan(0);
    expect(section()).toHaveTextContent(`${9 - empty.length} of 9 planets used`);
    expect(warnings().join("\n")).toMatch(new RegExp(`${empty.length} slots? (is|are) empty`));
  });

  it("has a block for each selected character, by name", () => {
    show({ characters: [plannerCharacter(2, "Bob", { planets: 2 }), plannerCharacter(1, "Alice", { planets: 3 })] });
    expect(within(section()).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Alice", "Bob"]);
    expect(slots("Bob")).toHaveLength(2);
  });

  it("changes with the market share cap", () => {
    show({ data: thin() });
    const before = text();
    expect(warnings()).toContain("The plan stops selling at 5% of what is on the market per reset: Refined AB, Refined AC.");
    fireEvent.change(screen.getByLabelText("Market share cap"), { target: { value: "100" } });
    expect(text()).not.toEqual(before);
    expect(warnings().join()).not.toContain("The plan stops selling");
  });

  it("opens a slot's own figures, and gives the focus back on Escape", () => {
    show({ data: thin(), observations: { ...NO_OBSERVATIONS, planets: [{ planetId: 103, customsTax: 0.02, npcOffice: false }] } });
    const row = slots().find((r) => r.textContent!.includes("Rich III"))!;
    const button = within(row).getByRole("button", { name: "Refined AB" });
    button.focus();
    fireEvent.click(button);
    expect(panel()).toHaveAccessibleName("Extract: Refined AB (Barren)");
    expect(panel()!.textContent).toContain(`= ${cell(row, "Profit")!.replace("*", "")} per day`);
    // Its tax was read in-game.
    expect(panel()).toHaveTextContent("Assumes 1,500 per head per hour (3-day program).");
    within(panel()!).getByRole("button", { name: "Close panel" }).focus();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(panel()).toBeNull();
    expect(button).toHaveFocus();
  });

  it("opens one slot at a time among several alike", () => {
    show();
    const [first, second] = slots();
    expect(first!.textContent).toBe(second!.textContent);
    fireEvent.click(second!);
    expect(within(block("Alice")).getAllByRole("button", { pressed: true })).toEqual([second!.querySelector(".pi-row-button")]);
    fireEvent.click(second!);
    expect(panel()).toBeNull();
  });

  it("states a character's own high-sec tax in the panel", () => {
    show({ characters: [plannerCharacter(1, "Alice"), plannerCharacter(2, "Bob", { customsCodeExpertise: 0 })] });
    fireEvent.click(slots("Bob")[0]!);
    expect(panel()).toHaveTextContent("20% high-sec customs tax (10% owner + 10% NPC for Bob)");
  });

  it("marks what rests on an assumption, in the rows and in the totals", () => {
    show({ data: thin() });
    for (const row of slots()) expect(cell(row, "Profit")).toMatch(/\*$/);
    expect(total("Profit per day")).toMatch(/\*$/);
    expect(within(section()).getByText("* rests on an assumed extraction rate or customs tax")).toBeInTheDocument();
  });

  it("marks hauling only where the rate is assumed", () => {
    const read = [101, 103, 104].flatMap((planetId) => [RA, RB].map((typeId) => ({ planetId, typeId, unitsPerHour: 15_000, heads: 10, programHours: 72 })));
    show({ data: thin(), observations: { planets: [], resources: read } });
    expect(total("Hauling per reset")).not.toContain("*");
    expect(total("Profit per day")).toContain("*");
  });

  it("shares a chain's profit across its planets when nothing is bought", () => {
    show(wide);
    fireEvent.click(screen.getByRole("radio", { name: "Own extraction only" }));
    const chain = slots().filter((r) => r.textContent!.includes("share of the Refined AB chain"));
    expect(chain.length).toBeGreaterThan(5);
    expect(new Set(chain.map((r) => cell(r, "Profit"))).size).toBe(1);
    expect(section()).toHaveTextContent("A chain's profit is shared evenly across its planets.");
    expect(section()).toHaveTextContent("Hauling counts goods moved between your own planets twice: out of one planet and into the next.");

    const factory = chain.find((r) => r.textContent!.startsWith("Factory"))!;
    fireEvent.click(factory);
    expect(panel()).toHaveTextContent("22 Advanced Industry Facilities");
    expect(panel()).toHaveTextContent(`Hauling per reset: ${factory.querySelector(".pi-haul")!.textContent!.replace("*", "").replace(/\s/g, " ")}`);
    expect(panel()).toHaveTextContent("One stage of the Refined AB chain. The revenue is for Refined AB and any surplus the extraction planets sell.");
    expect(panel()).not.toHaveTextContent(/per day:|Working capital/);

    const money = within(panel()!).getByText(/^Revenue/).textContent!;
    const [start, customs, fees, profit, planets, share] =
      /^Revenue (\S+)M − customs (\S+)M − fees (\S+)M = (\S+)M per day ÷ (\d+) planets = (\S+)M for this planet$/.exec(money)!.slice(1).map(Number);
    expect(start! - customs! - fees!).toBeCloseTo(profit!, 6);
    expect(planets).toBe(chain.length);
    expect(share).toBe(million(cell(factory, "Profit")!));
    expect(Math.abs(profit! - share! * planets!)).toBeLessThan(0.005 * (planets! + 1));
  });

  it("adds up its rows when nothing is bought too", () => {
    show({ ...wide, ...store({ inputs: "own" }) });
    const sum = (of: (row: HTMLElement) => number) => slots().filter((r) => r.textContent !== "Empty").reduce((n, r) => n + of(r), 0);
    expect(slots()).toHaveLength(16);
    expect(Math.abs(million(total("Profit per day")) - sum((r) => million(cell(r, "Profit")!)))).toBeLessThan(0.09);
    const [, into, out] = /^([\d,]+)\sm³\sin\s· ([\d,]+)\sm³\sout\*$/.exec(total("Hauling per reset"))!.map((t) => Number(t.replaceAll(",", "")));
    expect(Math.abs(into! - sum((r) => haul(r).in))).toBeLessThanOrEqual(8);
    expect(Math.abs(out! - sum((r) => haul(r).out))).toBeLessThanOrEqual(8);
  });

  it("has no note on goods moved between planets while no chain is placed", () => {
    show(store({ inputs: "own" }));
    expect(section()).not.toHaveTextContent("share of the");
    expect(section()).not.toHaveTextContent("Hauling counts goods");
  });

  it("says when a whole chain does not fit", () => {
    show(store({ inputs: "own" }));
    expect(warnings().join("\n")).toMatch(/: a full chain needs \d+ planets, more than this plan can give it\./);
  });

  it("plans factories only without a system in range", () => {
    show(store({ maxJumps: 1 }));
    expect(warnings()).toContain("No low-sec system chosen: extraction has nowhere to go.");
    expect(slots()).toHaveLength(5);
  });

  it("copies each planet's own setup, at its character's command centre level", async () => {
    const writeText = stubClipboard();
    const data = { ...templateMarket, products: thin().products };
    show({ data, characters: [plannerCharacter(1, "Alice", { planets: 9 }), plannerCharacter(2, "Bob", { planets: 3, ccLevel: 4 })] });
    const planets = [["Alice", 5], ["Bob", 4]] as const;
    const pressed = new Set<number>();
    for (const [name, level] of planets) {
      for (const row of slots(name).filter((r) => r.textContent !== "Empty")) {
        await act(async () => { fireEvent.click(copyButton(row)); });
        const t = lastTemplate(writeText);
        expect(t.CmdCtrLv).toBe(level);
        expect(t.Pln).toBe(row.textContent!.startsWith("Factory") ? BARREN_TYPE : PLANET_AB);
        expect(t.Cmt).toContain(` ${row.querySelector(".pi-row-button")!.textContent} · `);
        expect(panel()).toBeNull();
        pressed.add(t.Pln);
        fireEvent.click(row);
        const heads = Number(/(\d+) heads/.exec(panel()!.textContent!)?.[1] ?? 0);
        expect(t.P.reduce((sum, p) => sum + p.H, 0)).toBe(heads);
        fireEvent.click(row);
      }
    }
    expect(pressed).toEqual(new Set([BARREN_TYPE, PLANET_AB]));
    expect(slots().some((r) => r.textContent === "Empty")).toBe(true);
  });

  it("has a template for every planet of a chain too", async () => {
    const writeText = stubClipboard();
    show({ ...wide, data: templateMarket, characters: [plannerCharacter(1, "Alice", { planets: 16, ccLevel: 4 })], ...store({ inputs: "own" }) });
    const chain = slots().filter((r) => r.textContent!.includes("share of the"));
    expect(chain.length).toBeGreaterThan(5);
    const kinds = new Set<number>();
    for (const row of chain) {
      await act(async () => { fireEvent.click(copyButton(row)); });
      const { CmdCtrLv, Pln } = lastTemplate(writeText);
      expect(CmdCtrLv).toBe(4);
      expect(Pln).toBe(row.textContent!.startsWith("Factory") ? BARREN_TYPE : PLANET_AB);
      kinds.add(Pln);
    }
    expect(kinds).toEqual(new Set([BARREN_TYPE, PLANET_AB]));
    expect(writeText).toHaveBeenCalledTimes(chain.length);
  });

  it("asks for a character when none is ticked", () => {
    show();
    fireEvent.click(screen.getByRole("checkbox", { name: /^Alice/ }));
    expect(section()).toHaveTextContent("Select at least one character to plan for.");
    expect(within(section()).queryByRole("table")).toBeNull();
  });

  it("gives the tables explicit roles, which the phone layout would otherwise drop", () => {
    show({ data: thin(), characters: [plannerCharacter(1, "Alice", { planets: 9 })] });
    for (const [tag, role] of [["thead", "rowgroup"], ["tbody", "rowgroup"], ["tr", "row"], ["th", "columnheader"], ["td", "cell"]]) {
      for (const el of block("Alice").querySelectorAll(tag!)) expect(el).toHaveAttribute("role", role);
    }
  });
});

describe("planWarningLines", () => {
  const systems = [lowsecSystem(1, [PLANET_AB])];
  const bought = DEFAULT_SETTINGS;
  const own = { ...DEFAULT_SETTINGS, inputs: "own" as const };
  const lines = (warnings: PlanWarning[], settings = bought, at = systems) => planWarningLines(warnings, indexProducts(PRODUCTS), settings, at);
  const cases: [PlanWarning, string, string[]?][] = [
    [{ kind: "shareCap", productId: XAB, side: "sold" }, "The plan stops selling at 5% of what is on the market per reset", ["Refined AB"]],
    [{ kind: "shareCap", productId: XAB, side: "bought" }, "The plan stops buying at 5% of what is on the market per reset", ["Refined AB"]],
    [{ kind: "noBook", productId: XAB }, "The market has nothing on the side of the order book the plan needs, so the plan cannot trade there", ["Refined AB"]],
    [{ kind: "sellsAndBuys", productId: XAB }, "The plan both sells and buys, because it does not move goods between your own planets", ["Refined AB"]],
    [{ kind: "missingPrice", count: 1 }, "1 setup or chain left out: a price is missing."],
    [{ kind: "missingPrice", count: 3 }, "3 setups or chains left out: a price is missing."],
    [{ kind: "extractionFull", unusedSlots: 4 }, "Extraction ran out of planets while 4 slots were still free. Add a system under Where."],
    [{ kind: "extractionFull", unusedSlots: 1 }, "Extraction ran out of planets while 1 slot was still free. Add a system under Where."],
    [{ kind: "chainTooBig", productId: SP2, planets: 49 }, "Specialized: a full chain needs 49 planets, more than this plan can give it. Buying inputs in Jita, or choosing more systems, changes that. The count is at the assumed extraction rate."],
    [{ kind: "noSystem" }, "No low-sec system chosen: extraction has nowhere to go."],
    [{ kind: "emptySlots", count: 3, reason: "nothingProfits" }, "3 slots are empty: nothing else makes a profit."],
    [{ kind: "emptySlots", count: 1, reason: "capReached" }, "1 slot is empty: the market share cap, or an empty order book, keeps out what else would make a profit."],
    [{ kind: "assumedRate", slots: 8 }, "8 planets rest on the assumed extraction rate."],
    [{ kind: "assumedTax", slots: 1 }, "1 planet rests on an assumed customs tax."],
  ];
  it.each(cases)("words %o", (warning, sentence, names = []) => {
    expect(lines([warning])).toEqual([{ sentence, names }]);
  });

  it("names every product of a kind and side in one line", () => {
    const cap = (productId: number, side: "sold" | "bought"): PlanWarning => ({ kind: "shareCap", productId, side });
    expect(lines([cap(XAB, "sold"), cap(RA, "bought"), cap(XAC, "sold"), cap(RB, "bought")]).map((l) => l.names))
      .toEqual([["Refined AB", "Refined AC"], ["Raw A", "Raw B"]]);
  });

  it("puts what limits the plan first, then the assumptions, then the market", () => {
    const order = ["No low-sec", "Extraction", "Specialized", "3 slots", "8 planets", "1 planet", "The plan stops", "The market has", "The plan both", "3 setups"];
    const one = (kind: PlanWarning["kind"]) => cases.filter(([w]) => w.kind === kind).at(-1)![0];
    const shuffled = (["missingPrice", "sellsAndBuys", "noBook", "shareCap", "assumedTax", "assumedRate", "emptySlots", "chainTooBig", "extractionFull", "noSystem"] as const).map(one);
    const got = lines(shuffled).map((l) => l.sentence);
    expect(got).toHaveLength(order.length);
    got.forEach((sentence, i) => expect(sentence.startsWith(i === 3 ? "1 slot" : i === 5 ? "1 planet" : order[i]!)).toBe(true));
  });

  it("blames empty slots on the lack of planets when none is left", () => {
    const empty: PlanWarning = { kind: "emptySlots", count: 3, reason: "nothingProfits" };
    const full: PlanWarning = { kind: "extractionFull", unusedSlots: 3 };
    const last = (...args: Parameters<typeof lines>) => lines(...args).at(-1)!.sentence;
    expect(last([full, empty], own)).toBe("3 slots are empty: extraction has no planet left.");
    expect(last([empty], own, [lowsecSystem(1, [])])).toBe("3 slots are empty: extraction has no planet left.");
    expect(last([empty], own)).toBe("3 slots are empty: nothing else makes a profit.");
    expect(last([full, empty], bought)).toBe("3 slots are empty: extraction has no planet left, and no factory makes a profit.");
    expect(last([empty], bought)).toBe("3 slots are empty: nothing else makes a profit.");
  });
});

describe("Warnings", () => {
  const products = PRODUCTS.map((p) => p.typeId);
  const list = (count: number) => render(
    <Warnings warnings={products.slice(0, count).map((productId) => ({ kind: "noBook", productId }))} index={indexProducts(PRODUCTS)} settings={DEFAULT_SETTINGS} systems={[]} />,
  );

  it("lists eight names in the line, and the whole list behind the rest", () => {
    list(9);
    const item = screen.getByRole("listitem");
    expect(item).toHaveTextContent("Refined AC and 1 more");
    const details = item.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(details).toHaveTextContent(/Raw A, .*Refined AC, Specialized$/);
  });

  it("needs no list for eight", () => {
    list(8);
    expect(screen.getByRole("listitem")).toHaveTextContent(/Refined AC\.$/);
    expect(document.querySelector("details")).toBeNull();
  });
});
