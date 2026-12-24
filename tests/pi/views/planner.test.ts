import { describe, expect, it } from "vitest";
import type { Colony } from "../../../src/lib/pi/colonies/types.js";
import { PI_LOADING } from "../../../src/lib/pi/market-words.js";
import { indexObservations } from "../../../src/lib/pi/planner/observations.js";
import { DEFAULT_SETTINGS, type PlannerSettings } from "../../../src/lib/pi/planner/settings.js";
import { chosenSystems, scoreSystems } from "../../../src/lib/pi/planner/systems.js";
import { buildContext, planFor, selectedCharacters, sellerOf } from "../../../src/lib/pi/planner/view.js";
import { planTotals } from "../../../src/lib/pi/planner/words.js";
import type { PiMarketData, PiObservations, PiPrice, PiSystem, PlannerCharacter } from "../../../src/lib/pi/types.js";
import { plannerView } from "../../../src/lib/pi/views/planner.js";
import { colony, extractor, HOUR, iso, T0 } from "../colonies/fixtures.js";
import { lowsecSystem, marketData, PA, PB, PC, PLANET_AB, PRODUCTS, RA, SP2, withPrices, XAB, XAC } from "../planner/fixtures.js";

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
/** An order book deep enough that the plan can trade. */
const market = marketData(withPrices(PRODUCTS, Object.fromEntries(
  Object.entries(PRICES).map(([id, price]) => [id, { buyVolume: 1e12, sellVolume: 1e12, ...price }]))));
const none: PiObservations = { planets: [], resources: [] };
const map: PiSystem[] = [lowsecSystem(1, [PLANET_AB]), lowsecSystem(2, [PLANET_AB, PLANET_AB])];

interface Over {
  market?: PiMarketData; characters?: PlannerCharacter[]; systems?: PiSystem[];
  settings?: Partial<PlannerSettings>; colonies?: Colony[];
}
const input = (over: Over = {}) => ({
  market: over.market ?? market, characters: over.characters ?? characters, systems: over.systems ?? [],
  observations: none, settings: { ...DEFAULT_SETTINGS, ...over.settings }, colonies: over.colonies ?? [],
});
const view = (over: Over = {}) => plannerView(input(over));

describe("the planner view", () => {
  it("words the settings", () => {
    expect(view().settings).toEqual([
      { label: "Reset every", value: "3 days" },
      { label: "Selling", value: "Instant" },
      { label: "Seller", value: "Lowest fees (Alice)" },
      { label: "Factory inputs", value: "Bought in Jita" },
      { label: "Search within", value: "6 jumps of Jita" },
      { label: "Characters", value: "Alice, Bob" },
    ]);
    const other = view({ settings: { resetDays: 1, selling: "orders", sellerId: 2, inputs: "own", maxJumps: 1 } });
    expect(other.settings.map((f) => f.value)).toEqual(["1 day", "Orders", "Bob", "Own extraction only", "1 jump of Jita", "Alice, Bob"]);
  });

  it("ranks the setups as the page does", () => {
    const shown = view();
    expect(shown.empty).toBeNull();
    expect(shown.body!.make).toMatchObject({ empty: null, top: 15 });
    const best = shown.body!.make.rows[0]!;
    expect(best).toMatchObject({ typeId: XAB, name: "Refined AB", tag: "Factory", detail: "processed → refined", main: "4.93M", loss: false });
    expect(best.figures.map((f) => f.label)).toEqual(["Stock needed", "Margin", "Hauling per reset", "Setup cost"]);
    expect(best.figures).toContainEqual({ label: "Margin", value: "17.0%" });
    expect(best.lines.at(-1)).toBe("Assumes 15% high-sec customs tax (10% owner + 5% NPC for Alice).");
    const extraction = shown.body!.make.rows.find((r) => r.tag === "Extract" && r.name === "Processed A")!;
    expect(extraction.main).toBe("1.33M*");
    expect(extraction.figures).toContainEqual({ label: "Stock needed", value: "—" });
    expect(shown.body!.make.notes).toEqual(["* rests on the assumed extraction rate", "Every profit rests on an assumed customs tax"]);
  });

  it("ranks the chains by profit per planet", () => {
    const { chains } = view().body!;
    expect(chains).toMatchObject({ empty: null, top: 10 });
    const [best] = chains.rows;
    expect(best).toMatchObject({ tag: null, detail: null });
    expect(best!.figures.map((f) => f.label)).toEqual(["Planets", "Profit per day"]);
    expect(best!.lines.at(-1)).toMatch(/^Assumes .*per head per hour/);
    expect(best!.lines.some((l) => l.startsWith("Out per day: "))).toBe(true);
  });

  it("scores the systems and says which are in use", () => {
    const { where } = view({ systems: map }).body!;
    expect(where).toMatchObject({ empty: null, top: 10 });
    expect(where.rows.map((r) => [r.name, r.inUse])).toEqual([["S2", true], ["S1", false]]);
    expect(where.rows[0]).toMatchObject({ id: 2, sec: "0.3", secClass: "sec-low", jumps: 4, lowsecJumps: 1, planets: "Barren 2" });
    expect(where.rows[0]!.score).toMatch(/^[\d.]+[kM]\*$/);
    expect(where.notes).toEqual(["* rests on an assumed extraction rate or customs tax", "In use: S2, the top score, until you tick one"]);
  });

  it("uses what is left of a selection that names characters and systems that are gone", () => {
    const shown = view({ systems: map, settings: { characterIds: [1, 999], sellerId: 999, systemIds: [999] } });
    expect(shown.settings).toContainEqual({ label: "Seller", value: "Lowest fees (Alice)" });
    expect(shown.settings).toContainEqual({ label: "Characters", value: "Alice" });
    expect(shown.body!.plan.characters.map((c) => c.name)).toEqual(["Alice"]);
    expect(shown.body!.where.rows.filter((r) => r.inUse).map((r) => r.name)).toEqual(["S2"]);
  });

  it("says why there is nobody to plan for", () => {
    const gone = view({ settings: { characterIds: [999] } });
    expect(gone.body).toBeNull();
    expect(gone.empty).toBe("Select at least one character to rank setups.");
    expect(gone.settings).toContainEqual({ label: "Characters", value: "—" });
    expect(gone.settings).toContainEqual({ label: "Seller", value: "Lowest fees" });
    const untrained = view({ characters: [characters[2]!] });
    expect(untrained.body).toBeNull();
    expect(untrained.empty).toBe("No character has Command Center Upgrades IV or higher yet. Tick a character to plan for them.");
  });

  it("plans factories without a map", () => {
    const { where, plan } = view().body!;
    expect(where.empty).toBe("The map is still loading. It arrives a few minutes after an update; reload shortly.");
    expect(where.rows).toEqual([]);
    expect(where.notes).toEqual([]);
    expect(plan.characters.flatMap((c) => c.slots).some((s) => s.tag === "Factory")).toBe(true);
  });

  it("says what each list's figure is", () => {
    for (const { make, chains, where, plan } of [view({ systems: map }).body!, view({ market: marketData(PRODUCTS) }).body!]) {
      expect([make.caption, chains.caption, where.caption, plan.caption]).toEqual([
        "ISK a day for one planet, after taxes and fees",
        "ISK a day per planet, nothing bought, after taxes and fees",
        "Score per day, on one character's best 5 planets",
        "ISK a day per planet, after taxes and fees",
      ]);
    }
  });

  it("holds up without any price", () => {
    const { make, chains } = view({ market: marketData(PRODUCTS) }).body!;
    expect(make.empty).toBe("No setup can be ranked.");
    expect(make.rows).toEqual([]);
    expect(make.notes).toEqual([expect.stringMatching(/^\d+ setups left out: a price is missing$/)]);
    expect(chains.empty).toBe("No product can be made and priced this way.");
  });

  it("waits for the game data", () => {
    const shown = view({ market: { products: [], planetTypes: [], buildings: {}, pricesAsOf: null } });
    expect(shown.empty).toBe(PI_LOADING);
    expect(shown.body).toBeNull();
    expect(shown.settings).toHaveLength(6);
  });

  it("has what the colonies make now by phase", () => {
    const made = marketData(withPrices(PRODUCTS, { [RA]: { sell: 6, buy: 5 } }));
    const { coloniesNow } = view({ market: made, colonies: [colony({ extractors: [extractor(RA)] })] }).body!.plan;
    expect(coloniesNow.map((p) => p.from)).toEqual([null, iso(T0), iso(T0 + 72 * HOUR)]);
    expect(coloniesNow[1]!.text).toBe("Your colonies now make about 285k a day, before customs tax and fees.");
    expect(view().body!.plan.coloniesNow).toEqual([]);
  });

  it("plans as the page does", () => {
    const { settings, systems } = input({ systems: map });
    const selected = selectedCharacters(characters, settings);
    const context = buildContext(market, selected, sellerOf(selected, settings), settings, indexObservations(none))!;
    const expected = planFor(context, selected, chosenSystems(scoreSystems(systems, context), settings));
    const { plan } = view({ systems: map }).body!;
    expect(plan.totals).toEqual(planTotals(expected).map((t) => ({ label: t.label, value: `${t.value}${t.marked ? "*" : ""}` })));
    expect(plan.characters.map((c) => [c.id, c.slots.length, c.empty])).toEqual(
      expected.characters.map((c) => [c.character.id, c.slots.length, c.empty]));
    expect(plan.characters[0]!.used).toBe(`${expected.characters[0]!.slots.length} of 6 planets used`);
    expect(plan.characters[0]!.slots[0]!.figures.map((f) => f.label)).toEqual(["Hauling per reset"]);
  });

  it("gives every row of a list its own key, like factories included", () => {
    const { make, chains, plan } = view({ systems: map }).body!;
    const slots = plan.characters.flatMap((c) => c.slots);
    const factories = plan.characters[0]!.slots.filter((s) => s.tag === "Factory");
    expect(new Set(factories.map((s) => s.typeId)).size).toBeLessThan(factories.length);
    for (const rows of [make.rows, chains.rows, slots]) expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });
});
