import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { DEFAULT_SETTINGS } from "../../../src/lib/pi/planner/settings.js";
import { lowsecSystem, PLANET_AB } from "../../pi/planner/fixtures.js";
import { bodyRows, cell, names, nameOfRow, NO_OBSERVATIONS, show, stubSettings, systemRow, systems, where } from "./support.js";

const use = (name: string) => screen.getByRole("checkbox", { name: `Use ${name}` });
const inUse = () => bodyRows(where()).filter((r) => within(r).queryByText("in use")).map(nameOfRow);
const store = (settings: object) => ({ savedSettings: { ...DEFAULT_SETTINGS, ...settings } });
let settings: ReturnType<typeof stubSettings>;
const saved = () => settings.saved();

beforeEach(() => {
  localStorage.clear();
  settings = stubSettings();
});

describe("SystemsTable", () => {
  it("comes between the tables of setups and the plan", () => {
    show();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["What to make", "Make it all yourself", "Where", "The plan"]);
  });

  it("lists the systems in range by score, with their figures", () => {
    show();
    expect(names()).toEqual(["Rich", "Middle", "Poor", "Dry"]);
    const row = systemRow("Rich");
    expect(cell(row, "Security")).toBe("0.3");
    expect(row.querySelector(".sec-low")).toHaveTextContent("0.3");
    expect(cell(row, "Jumps")).toBe("6");
    expect(cell(row, "Low-sec jumps")).toBe("2");
    expect(row.querySelector(".pi-from")).toHaveTextContent("Barren 3 · Gas 1");
    expect(cell(row, "Score")).toMatch(/^[\d.]+M\*$/);
    expect(within(where().parentElement!).getByText("* rests on an assumed extraction rate or customs tax")).toBeInTheDocument();
  });

  it("shows a dash for a system where nothing makes a profit", () => {
    show();
    expect(cell(systemRow("Dry"), "Score")).toBe("—");
  });

  it("drops the mark once everything behind the score was read in-game", () => {
    show({ observations: {
      planets: [{ planetId: 301, customsTax: 0.05, npcOffice: false }],
      resources: [11, 12].map((typeId) => ({ planetId: 301, typeId, unitsPerHour: 15_000, heads: 10, programHours: 72 })),
    } });
    expect(cell(systemRow("Poor"), "Score")).toMatch(/M$/);
    expect(cell(systemRow("Rich"), "Score")).toMatch(/M\*$/);
  });

  it("keeps the mark while only the tax or only the rate was read", () => {
    show({ observations: { ...NO_OBSERVATIONS, planets: [{ planetId: 301, customsTax: 0.05, npcOffice: false }] } });
    expect(cell(systemRow("Poor"), "Score")).toMatch(/\*$/);
  });

  it("sorts by a numeric column, and the other way on a second click", () => {
    show();
    const jumps = within(where()).getByRole("button", { name: "Jumps" });
    fireEvent.click(jumps);
    expect(names()).toEqual(["Rich", "Middle", "Dry", "Poor"]);
    fireEvent.click(jumps);
    expect(names()).toEqual(["Poor", "Dry", "Middle", "Rich"]);
    expect(within(where()).getByRole("columnheader", { name: "Jumps" })).toHaveAttribute("aria-sort", "ascending");
    for (const name of ["Security", "Low-sec jumps", "Score per day"]) expect(within(where()).getByRole("button", { name })).toBeInTheDocument();
  });

  it("shows ten systems until asked for all, and names a ticked one that is not among them", () => {
    show({ map: Array.from({ length: 12 }, (_, i) => ({ ...lowsecSystem(101 + i, [PLANET_AB]), name: `N${String(i + 1).padStart(2, "0")}` })), ...store({ systemIds: [112] }) });
    expect(names()).toHaveLength(10);
    expect(names()).not.toContain("N12");
    expect(screen.getByText("In use: N12")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show all 12" }));
    expect(names()).toHaveLength(12);
  });

  it("stores ticked systems in the order ticked, and drops an unticked one", async () => {
    show();
    fireEvent.click(use("Poor"));
    fireEvent.click(use("Rich"));
    expect((await saved()).systemIds).toEqual([3, 1]);
    expect(screen.getByText("In use, in this order: Poor, Rich")).toBeInTheDocument();
    fireEvent.click(use("Poor"));
    expect((await saved()).systemIds).toEqual([1]);
    expect(use("Poor")).not.toBeChecked();
    expect(use("Rich")).toBeChecked();
    // Ticking is not selecting.
    expect(screen.queryByRole("table", { name: /^Planets in/ })).toBeNull();
  });

  it("reads the top-scored system as in use while none is ticked", () => {
    show();
    expect(inUse()).toEqual(["Rich"]);
    expect(use("Rich")).not.toBeChecked();
    expect(screen.getByText("In use: Rich, the top score, until you tick one")).toBeInTheDocument();
    fireEvent.click(use("Middle"));
    expect(inUse()).toEqual([]);
  });

  it("takes ten systems at most", () => {
    const map = Array.from({ length: 11 }, (_, i) => ({ ...lowsecSystem(101 + i, [PLANET_AB]), name: `N${i + 1}` }));
    show({ map, ...store({ systemIds: map.slice(0, 10).map((s) => s.id) }) });
    fireEvent.click(screen.getByRole("button", { name: "Show all 11" }));
    expect(use("N11")).toBeDisabled();
    expect(use("N1")).toBeEnabled();
    fireEvent.click(use("N1"));
    expect(use("N11")).toBeEnabled();
  });

  it("ignores a stored system that is not in range", () => {
    show(store({ systemIds: [5, 424242] }));
    expect(inUse()).toEqual(["Rich"]);
    fireEvent.click(use("Poor"));
    expect(screen.getByText("In use: Poor")).toBeInTheDocument();
  });

  it("makes room for a tick when ten stored systems are all out of range", async () => {
    show(store({ systemIds: Array.from({ length: 10 }, (_, i) => 900 + i) }));
    fireEvent.click(use("Poor"));
    expect(use("Poor")).toBeChecked();
    expect((await saved()).systemIds).toEqual([3]);
  });

  it("says how far the nearest system is when none is in range", () => {
    show(store({ maxJumps: 1 }));
    expect(screen.getByText("No low-sec system within 1 jump of Jita. The nearest is 3 jumps away.")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Where" })).toBeNull();
  });

  it("says the map is loading when no system was loaded at all", () => {
    show({ map: [] });
    expect(screen.getByText("The map is still loading. It arrives a few minutes after an update; reload shortly.")).toBeInTheDocument();
    expect(screen.queryByText(/^No low-sec system within/)).toBeNull();
  });

  it("follows the search distance", () => {
    show();
    fireEvent.change(screen.getByLabelText("Search within"), { target: { value: "9" } });
    expect(names()).toContain("Remote");
    expect(names()).toHaveLength(systems.length);
  });

  it("gives the table explicit roles, which the phone layout would otherwise drop", () => {
    show();
    for (const [tag, role] of [["thead", "rowgroup"], ["tbody", "rowgroup"], ["tr", "row"], ["th", "columnheader"], ["td", "cell"]]) {
      for (const el of where().querySelectorAll(tag!)) expect(el).toHaveAttribute("role", role);
    }
  });
});
