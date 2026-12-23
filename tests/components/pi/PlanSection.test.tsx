import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { planWarningText } from "../../../src/app/pi/words.js";
import { indexProducts } from "../../../src/lib/pi/planner/fit.js";
import type { PlanWarning } from "../../../src/lib/pi/planner/plan.js";
import { DEFAULT_SETTINGS } from "../../../src/lib/pi/planner/settings.js";
import { lowsecSystem, PLANET_AB, plannerCharacter, PRODUCTS, RA, RB, SP2, XAB, XAC } from "../../pi/planner/fixtures.js";
import { cell, KEY, marketWith, NO_OBSERVATIONS, show } from "./support.js";

const section = () => screen.getByRole("region", { name: "The plan" });
const block = (name: string) => within(section()).getByRole("table", { name });
const slots = (name = "Alice") => within(block(name)).getAllByRole("row").slice(1);
const text = (name?: string) => slots(name).map((r) => r.textContent);
const total = (label: string) => within(section()).getByText(label, { selector: "dt" }).nextElementSibling!.textContent!;
const warnings = () => within(within(section()).getByRole("list", { name: "Warnings" })).getAllByRole("listitem").map((li) => li.textContent);
const panel = () => screen.queryByRole("region", { name: /^(Extract|Factory): / });
const store = (settings: object) => localStorage.setItem(KEY, JSON.stringify(settings));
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

beforeEach(() => localStorage.clear());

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
    expect(warnings()).toContain("Refined AB: the plan stops at 5% of what is on the market per reset.");
    fireEvent.change(screen.getByLabelText("Market share cap"), { target: { value: "100" } });
    expect(text()).not.toEqual(before);
    expect(warnings().join()).not.toContain("the plan stops at");
  });

  it("opens a slot's own figures, and gives the focus back on Escape", () => {
    show({ data: thin(), observations: { ...NO_OBSERVATIONS, planets: [{ planetId: 103, customsTax: 0.02, npcOffice: false }] } });
    const row = slots().find((r) => r.textContent!.includes("Rich III"))!;
    const button = within(row).getByRole("button");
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
    expect(within(block("Alice")).getAllByRole("button", { pressed: true })).toEqual([within(second!).getByRole("button")]);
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
    expect(panel()).toHaveTextContent("No money is shown for this planet alone: it is one stage of the Refined AB chain, which is sold as a whole.");
    expect(panel()).not.toHaveTextContent(/Revenue|per day:|Working capital/);
  });

  it("says when a whole chain does not fit", () => {
    store({ inputs: "own" });
    show();
    expect(warnings().join("\n")).toMatch(/: a full chain needs \d+ planets, more than this plan can give it\./);
  });

  it("plans factories only without a system in range", () => {
    store({ maxJumps: 1 });
    show();
    expect(warnings()).toContain("No low-sec system chosen: extraction has nowhere to go.");
    expect(slots()).toHaveLength(5);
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

describe("planWarningText", () => {
  const index = indexProducts(PRODUCTS);
  const cases: [PlanWarning, string][] = [
    [{ kind: "shareCap", productId: XAB, side: "sold" }, "Refined AB: the plan stops at 5% of what is on the market per reset."],
    [{ kind: "shareCap", productId: XAB, side: "bought" }, "Refined AB: the plan stops buying at 5% of what is on the market per reset."],
    [{ kind: "noBook", productId: XAB }, "Refined AB: the order book has none on the side the plan trades with, so the plan leaves it out."],
    [{ kind: "missingPrice", count: 1 }, "1 setup or chain left out: a price is missing."],
    [{ kind: "missingPrice", count: 3 }, "3 setups or chains left out: a price is missing."],
    [{ kind: "extractionFull", unusedSlots: 4 }, "Extraction ran out of planets while 4 slots were still free. Add a system under Where."],
    [{ kind: "extractionFull", unusedSlots: 1 }, "Extraction ran out of planets while 1 slot was still free. Add a system under Where."],
    [{ kind: "chainTooBig", productId: SP2, planets: 49 }, "Specialized: a full chain needs 49 planets, more than this plan can give it. Buying inputs in Jita, or choosing more systems, changes that."],
    [{ kind: "noSystem" }, "No low-sec system chosen: extraction has nowhere to go."],
    [{ kind: "emptySlots", count: 3, reason: "nothingProfits" }, "3 slots are empty: nothing else makes a profit."],
    [{ kind: "emptySlots", count: 1, reason: "capReached" }, "1 slot is empty: the market share cap, or an empty order book, keeps out what else would make a profit."],
    [{ kind: "sellsAndBuys", productId: XAB }, "Refined AB: the plan both sells and buys it. It does not move goods between your own planets."],
    [{ kind: "assumedRate", slots: 8 }, "8 planets rest on the assumed extraction rate."],
    [{ kind: "assumedTax", slots: 1 }, "1 planet rests on an assumed customs tax."],
  ];
  it.each(cases)("words %o", (warning, sentence) => {
    expect(planWarningText(warning, index, DEFAULT_SETTINGS)).toBe(sentence);
  });
});
