import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../../../src/lib/pi/planner/settings.js";
import {
  ASSUMED_NOTE, CHAINS_EMPTY, coloniesText, inUseText, isAssumed, leftOutText, noneInRangeText, nobodyText, placeOf, planetCounts,
  planNotes, planTotals, rankingNotes, setupMargin, setupsEmptyText, warningText,
} from "../../../src/lib/pi/planner/words.js";
import type { Plan, PlanSlot } from "../../../src/lib/pi/planner/plan.js";
import type { SetupResult } from "../../../src/lib/pi/planner/setups.js";
import type { SystemScore } from "../../../src/lib/pi/planner/systems.js";
import { lowsecSystem, marketData, PLANET_AB, PLANET_C, PRODUCTS } from "./fixtures.js";

const { planetTypes } = marketData(PRODUCTS);
const setup = (over: object = {}) => ({ revenue: 100, profit: 25, assumptions: [], spec: { needsHightechPlanet: false }, ...over }) as unknown as SetupResult;
const slot = (over: object = {}) => ({ chainProductId: null, place: null, result: setup(), ...over }) as unknown as PlanSlot;
const planOf = (...slots: PlanSlot[]) => ({
  totals: { profitPerDay: 1_000_000, profitPerMonth: 30_000_000, setupCost: 2_000_000, haulInM3: 10, haulOutM3: 20, workingCapital: 0 },
  characters: [{ slots }],
}) as unknown as Plan;

describe("the Planner tab's words", () => {
  it("works out a setup's margin, and none without revenue", () => {
    expect(setupMargin(setup())).toBe(0.25);
    expect(setupMargin(setup({ revenue: 0 }))).toBeNull();
  });

  it("says why a table is empty", () => {
    expect(setupsEmptyText(0)).toBe("No setup fits the command centre.");
    expect(setupsEmptyText(2)).toBe("No setup can be ranked.");
    expect(CHAINS_EMPTY).toBe("No product can be made and priced this way.");
  });

  it("notes what a table rests on and left out", () => {
    expect(rankingNotes(true, 1, "setup")).toEqual([
      "* rests on the assumed extraction rate", "Every profit rests on an assumed customs tax", "1 setup left out: a price is missing",
    ]);
    expect(rankingNotes(false, 0, "product")).toEqual(["Every profit rests on an assumed customs tax"]);
    expect(leftOutText(2, "product")).toBe("2 products left out: a price is missing");
    expect(ASSUMED_NOTE).toBe("* rests on an assumed extraction rate or customs tax");
  });

  it("says what to do with nobody selected", () => {
    expect(nobodyText(DEFAULT_SETTINGS)).toBe("No character has Command Center Upgrades IV or higher yet. Tick a character to plan for them.");
    expect(nobodyText({ ...DEFAULT_SETTINGS, characterIds: [] })).toBe("Select at least one character to rank setups.");
  });

  it("counts a system's planets by type", () => {
    expect(planetCounts(lowsecSystem(1, [PLANET_C, PLANET_AB, PLANET_AB]), planetTypes)).toBe("Barren 2 · Gas 1");
    expect(planetCounts(lowsecSystem(1, []), planetTypes)).toBe("—");
  });

  it("says why no system is in range", () => {
    expect(noneInRangeText([], 8)).toBe("The map is still loading. It arrives a few minutes after an update; reload shortly.");
    expect(noneInRangeText([lowsecSystem(1, [])], 1)).toBe("No low-sec system within 1 jump of Jita. The nearest is 4 jumps away.");
  });

  it("names the systems in use", () => {
    const chosen = [1, 2].map((id) => ({ system: lowsecSystem(id, []) }) as SystemScore);
    expect(inUseText(chosen.slice(0, 1), true)).toBe("In use: S1, the top score, until you tick one");
    expect(inUseText(chosen.slice(0, 1), false)).toBe("In use: S1");
    expect(inUseText(chosen, false)).toBe("In use, in this order: S1, S2");
  });

  it("says where a slot is", () => {
    const systems = [lowsecSystem(1, [PLANET_AB])];
    expect(placeOf(slot(), systems)).toBe("Any high-sec planet");
    expect(placeOf(slot({ result: setup({ spec: { needsHightechPlanet: true } }) }), systems)).toBe("Any high-sec Barren or Temperate planet");
    expect(placeOf(slot({ place: { systemId: 1, planetId: 101 } }), systems)).toBe("S1 I");
    expect(placeOf(slot({ place: { systemId: 9, planetId: 901 } }), systems)).toBe("Planet 901");
  });

  it("marks a plan's totals by what they rest on", () => {
    expect(isAssumed(slot())).toBe(false);
    expect(isAssumed(slot({ chainProductId: 41 }))).toBe(true);
    expect(planTotals(planOf(slot({ result: setup({ assumptions: ["lowsecTax"] }) })))).toEqual([
      { label: "Profit per day", value: "1M", marked: true },
      { label: "Profit per month", value: "30M", marked: true },
      { label: "Setup cost, once", value: "2M", marked: false },
      { label: "Hauling per reset", value: "10\u00a0m³\u00a0in\u00a0· 20\u00a0m³\u00a0out", marked: false },
      { label: "Working capital", value: "0", marked: false },
    ]);
  });

  it("notes a plan's assumptions and chains", () => {
    expect(planNotes(planOf(slot()))).toEqual([]);
    expect(planNotes(planOf(slot({ chainProductId: 41 })))).toEqual([
      ASSUMED_NOTE,
      "Hauling counts goods moved between your own planets twice: out of one planet and into the next.",
      "A chain's profit is shared evenly across its planets.",
    ]);
  });

  it("words the colonies' total", () => {
    expect(coloniesText({ perDay: 5_000_000, someUnpriced: false })).toBe("Your colonies now make about 5M a day, before customs tax and fees.");
    expect(coloniesText({ perDay: null, someUnpriced: true }))
      .toBe("Your colonies now make about — a day, before customs tax and fees. Some goods have no price.");
  });

  it("writes a warning with every name", () => {
    expect(warningText({ sentence: "Stops", names: ["A", "B"] })).toBe("Stops: A, B.");
    expect(warningText({ sentence: "2 slots are empty.", names: [] })).toBe("2 slots are empty.");
  });
});
