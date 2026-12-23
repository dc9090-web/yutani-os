import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { lowsecSystem, PLANET_AB } from "../../pi/planner/fixtures.js";
import { bodyOf, cell, NO_OBSERVATIONS, show, stubEndpoint, systemRow } from "./support.js";

const planets = () => screen.queryByRole("table", { name: /^Planets in/ });
const pick = (name: string) => fireEvent.click(within(systemRow(name)).getByRole("button", { name }));
/** The row with a planet's figures, not the one with its fields. */
const planetRow = (name: string) => within(planets()!).getByRole("rowheader", { name: new RegExp(`^${name}\\b`) }).closest("tr")!;
const tax = (name: string) => within(screen.getByRole("group", { name: `Customs office, ${name}` })).getByLabelText("Customs tax");
const enter = (field: HTMLElement, value: string) => { fireEvent.change(field, { target: { value } }); fireEvent.blur(field); };

beforeEach(() => { localStorage.clear(); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("SystemPlanets", () => {
  it("lists the planets of the selected system with their best setup", () => {
    show();
    expect(planets()).toBeNull();
    pick("Rich");
    expect(planets()).toHaveAccessibleName("Planets in Rich");
    expect(within(planets()!).getAllByRole("rowheader").map((h) => h.textContent)).toEqual(["Rich I", "Rich II", "Rich III", "Rich IV"]);
    const barren = planetRow("Rich I");
    expect(barren).toHaveTextContent("Barren");
    expect(barren).toHaveTextContent("Refined AB");
    expect(cell(barren, "Profit")).toMatch(/M\*$/);
    pick("Rich");
    expect(planets()).toBeNull();
  });

  it("shows dashes where no setup makes a profit", () => {
    show();
    pick("Dry");
    expect(cell(planetRow("Dry I"), "Profit")).toBe("—");
    expect(planetRow("Dry I").querySelector(".pi-from")).toHaveTextContent("—");
  });

  it("numbers a system's outer planets in Roman numerals", () => {
    const system = { ...lowsecSystem(7, [PLANET_AB, PLANET_AB]), name: "Far" };
    system.planets = [{ ...system.planets[0]!, index: 9 }, { ...system.planets[1]!, index: 14 }];
    show({ map: [system] });
    pick("Far");
    expect(within(planets()!).getAllByRole("rowheader").map((h) => h.textContent)).toEqual(["Far IX", "Far XIV"]);
  });

  it("tags the planets with readings", () => {
    show({ observations: { ...NO_OBSERVATIONS, planets: [{ planetId: 103, customsTax: 0.05, npcOffice: false }] } });
    pick("Rich");
    expect(within(planetRow("Rich III")).getByText("observed")).toBeInTheDocument();
    expect(within(planets()!).getAllByText("observed")).toHaveLength(1);
  });

  it("goes when its system falls out of range", () => {
    show();
    pick("Rich");
    fireEvent.change(screen.getByLabelText("Search within"), { target: { value: "5" } });
    expect(planets()).toBeNull();
  });

  it("saves a tax once and re-reckons the planet from the answer", async () => {
    const fetch = stubEndpoint();
    show();
    pick("Poor");
    const [profit, score] = [cell(planetRow("Poor I"), "Profit"), cell(systemRow("Poor"), "Score")];
    enter(tax("Poor I"), "3");
    expect(cell(planetRow("Poor I"), "Profit")).toBe(profit);
    await waitFor(() => expect(cell(planetRow("Poor I"), "Profit")).not.toBe(profit));
    expect(cell(systemRow("Poor"), "Score")).not.toBe(score);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toBe("/api/pi/observations");
    expect(fetch.mock.calls[0]![1].method).toBe("PUT");
    expect(bodyOf(fetch)).toEqual({ kind: "planet", planetId: 301, value: { customsTax: 0.03, npcOffice: false } });

    enter(tax("Poor I"), "");
    await waitFor(() => expect(cell(planetRow("Poor I"), "Profit")).toBe(profit));
    expect(bodyOf(fetch, 1)).toEqual({ kind: "planet", planetId: 301, value: null });
  });

  it.each([
    ["the server's reason", async () => Response.json({ error: "unknown planet or resource" }, { status: 404 }), "Could not save: unknown planet or resource"],
    ["an answer that is not JSON", async () => new Response("<html>", { status: 502 }), "Could not save: the server answered 502"],
    ["a lost connection", async () => { throw new TypeError("Failed to fetch"); }, "Could not save: the server could not be reached"],
    ["an expired sign-in", async () => Object.defineProperty(new Response("<html>"), "redirected", { value: true }), "Could not save: you are signed out. Reload the page to sign in"],
  ])("shows %s and leaves the figures alone", async (_what, answer, message) => {
    vi.stubGlobal("fetch", vi.fn(answer));
    show();
    pick("Poor");
    const profit = cell(planetRow("Poor I"), "Profit");
    enter(tax("Poor I"), "3");
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(tax("Poor I")).toHaveValue("3");
    expect(cell(planetRow("Poor I"), "Profit")).toBe(profit);
    expect(within(planets()!).queryByText("observed")).toBeNull();
  });

  it("sends one save at a time, so an older answer never replaces a newer one", async () => {
    const fetch = stubEndpoint();
    const answer = fetch.getMockImplementation()!;
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    fetch.mockImplementationOnce(async (...args) => { await held; return answer(...args); });
    show();
    pick("Middle");
    enter(tax("Middle I"), "3");
    enter(tax("Middle II"), "4");
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    release();
    await waitFor(() => expect(within(planets()!).getAllByText("observed")).toHaveLength(2));
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
