import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { lowsecSystem, PLANET_AB, RA, RB } from "../../pi/planner/fixtures.js";
import { bodyOf, cell, NO_OBSERVATIONS, show, stubEndpoint, stubSettings, systemRow } from "./support.js";

const planets = () => screen.queryByRole("table", { name: /^Planets in/ });
const pick = (name: string) => fireEvent.click(within(systemRow(name)).getByRole("button", { name }));
/** The row with a planet's figures, not the one with its fields. */
const planetRow = (name: string) => within(planets()!).getByRole("rowheader", { name: new RegExp(`^${name}\\b`) }).closest("tr")!;
const tax = (name: string) => within(screen.getByRole("group", { name: `Customs office, ${name}` })).getByLabelText("Customs tax");
const fold = (name: string) => within(planetRow(name)).getByRole("button", { name: `Readings, ${name}` });
const pickAndOpen = (system: string, ...folded: string[]) => { pick(system); for (const name of folded) fireEvent.click(fold(name)); };
const enter = (field: HTMLElement, value: string) => { fireEvent.change(field, { target: { value } }); fireEvent.blur(field); };

// The tests that save readings stub the endpoint for those over this one.
beforeEach(() => { localStorage.clear(); stubSettings(); vi.spyOn(console, "error").mockImplementation(() => {}); });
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

  it("folds the fields away, but for planets with a reading", () => {
    show({ observations: { ...NO_OBSERVATIONS, planets: [{ planetId: 103, customsTax: 0.05, npcOffice: false }] } });
    pick("Rich");
    expect(screen.getAllByRole("group", { name: /^Customs office/ })).toHaveLength(1);
    expect(fold("Rich III")).toHaveAttribute("aria-expanded", "true");
    expect(fold("Rich I")).toHaveAttribute("aria-expanded", "false");
    const fields = document.getElementById(fold("Rich I").getAttribute("aria-controls")!)!;
    expect(fields).not.toBeVisible();
    fireEvent.click(fold("Rich I"));
    expect(fold("Rich I")).toHaveAttribute("aria-expanded", "true");
    expect(fields).toBeVisible();
    fireEvent.click(fold("Rich I"));
    expect(fields).not.toBeVisible();
  });

  it("stays open while an edit is invalid, and is not folded by putting it right", async () => {
    stubEndpoint();
    show();
    pickAndOpen("Poor", "Poor I");
    enter(tax("Poor I"), "250");
    fireEvent.click(fold("Poor I"));
    expect(fold("Poor I")).toHaveAttribute("aria-expanded", "true");
    enter(tax("Poor I"), "5");
    await waitFor(() => expect(within(planets()!).getByText("observed")).toBeInTheDocument());
    expect(fold("Poor I")).toHaveAttribute("aria-expanded", "true");
  });

  it("folds once the edit it was closed on is saved", async () => {
    stubEndpoint();
    show();
    pickAndOpen("Poor", "Poor I");
    enter(tax("Poor I"), "5");
    fireEvent.click(fold("Poor I"));
    expect(fold("Poor I")).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(fold("Poor I")).toHaveAttribute("aria-expanded", "false"));
  });

  const refuse = (fetch: ReturnType<typeof stubEndpoint>) =>
    fetch.mockImplementationOnce(async () => Response.json({ error: "unknown planet or resource" }, { status: 404 }));
  const line = (what: string) => `Could not save the ${what}: unknown planet or resource`;

  it("keeps a failed save in sight under Where after switching system, until it is dismissed", async () => {
    refuse(stubEndpoint());
    show();
    pickAndOpen("Poor", "Poor I");
    enter(tax("Poor I"), "3");
    pick("Rich");
    expect(await screen.findByText(line("customs tax for Poor I"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss: customs tax for Poor I" }));
    expect(screen.queryByText(line("customs tax for Poor I"))).toBeNull();
  });

  it("clears a failure under Where when its field goes back to what is stored", async () => {
    refuse(stubEndpoint());
    show({ observations: { ...NO_OBSERVATIONS, planets: [{ planetId: 301, customsTax: 0.07, npcOffice: false }] } });
    pick("Poor");
    enter(tax("Poor I"), "3");
    expect(await screen.findByText(line("customs tax for Poor I"))).toBeInTheDocument();
    enter(tax("Poor I"), "7");
    expect(screen.queryByText(line("customs tax for Poor I"))).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps a failure when another planet's reading is saved, and clears it when its own is", async () => {
    refuse(stubEndpoint());
    show();
    pickAndOpen("Middle", "Middle I", "Middle II");
    enter(tax("Middle I"), "3");
    expect(await screen.findByText(line("customs tax for Middle I"))).toBeInTheDocument();
    enter(tax("Middle II"), "4");
    await waitFor(() => expect(within(planetRow("Middle II")).getByText("observed")).toBeInTheDocument());
    expect(screen.getByText(line("customs tax for Middle I"))).toBeInTheDocument();
    enter(tax("Middle I"), "5");
    await waitFor(() => expect(screen.queryByText(line("customs tax for Middle I"))).toBeNull());
  });

  it("shows every failure, by row", async () => {
    const fetch = stubEndpoint();
    refuse(fetch);
    refuse(fetch);
    show();
    pickAndOpen("Poor", "Poor I");
    enter(tax("Poor I"), "3");
    const raw = within(screen.getByRole("group", { name: "Raw A, Poor I" }));
    fireEvent.change(raw.getByLabelText("Units per hour"), { target: { value: "15000" } });
    fireEvent.change(raw.getByLabelText("Heads"), { target: { value: "10" } });
    enter(raw.getByLabelText(/^Program/), "72");
    expect(await screen.findByText(line("Raw A reading for Poor I"))).toBeInTheDocument();
    expect(screen.getByText(line("customs tax for Poor I"))).toBeInTheDocument();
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
    pickAndOpen("Poor", "Poor I");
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

  it("keeps a colony's reading when another row is saved and cleared", async () => {
    const fetch = stubEndpoint();
    show({ observations: { planets: [], resources: [{ planetId: 301, typeId: RA, unitsPerHour: 9000, heads: 4, programHours: 72, colony: { characterName: "Ann" } }] } });
    pick("Poor");
    const line = () => screen.getByRole("group", { name: "Raw A, Poor I" });
    const profit = cell(planetRow("Poor I"), "Profit");
    enter(tax("Poor I"), "3");
    await waitFor(() => expect(cell(planetRow("Poor I"), "Profit")).not.toBe(profit));
    expect(line()).toHaveTextContent("from Ann's colony");
    enter(tax("Poor I"), "");
    await waitFor(() => expect(cell(planetRow("Poor I"), "Profit")).toBe(profit));
    expect(line()).toHaveTextContent("from Ann's colony");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps a colony's reading when another resource of its planet is saved", async () => {
    const fetch = stubEndpoint();
    show({ observations: { planets: [], resources: [{ planetId: 301, typeId: RA, unitsPerHour: 9000, heads: 4, programHours: 72, colony: { characterName: "Ann" } }] } });
    pick("Poor");
    const profit = cell(planetRow("Poor I"), "Profit");
    const raw = within(screen.getByRole("group", { name: "Raw B, Poor I" }));
    fireEvent.change(raw.getByLabelText("Units per hour"), { target: { value: "90000" } });
    fireEvent.change(raw.getByLabelText("Heads"), { target: { value: "10" } });
    enter(raw.getByLabelText(/^Program/), "72");
    await waitFor(() => expect(cell(planetRow("Poor I"), "Profit")).not.toBe(profit));
    expect(bodyOf(fetch)).toEqual({ kind: "resource", planetId: 301, typeId: RB, value: { unitsPerHour: 90_000, heads: 10, programHours: 72 } });
    expect(screen.getByRole("group", { name: "Raw A, Poor I" })).toHaveTextContent("from Ann's colony");
    expect(raw.getByLabelText("Units per hour")).toHaveValue("90000");
  });

  it.each([
    ["the server's reason", async () => Response.json({ error: "unknown planet or resource" }, { status: 404 }), "Could not save: unknown planet or resource"],
    ["an answer that is not JSON", async () => new Response("<html>", { status: 502 }), "Could not save: the server answered 502"],
    ["a lost connection", async () => { throw new TypeError("Failed to fetch"); }, "Could not save: the server could not be reached"],
    ["an expired sign-in", async () => Object.defineProperty(new Response("<html>"), "redirected", { value: true }), "Could not save: you are signed out. Reload the page to sign in"],
  ])("shows %s and leaves the figures alone", async (_what, answer, message) => {
    vi.stubGlobal("fetch", vi.fn(answer));
    show();
    pickAndOpen("Poor", "Poor I");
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
    pickAndOpen("Middle", "Middle I", "Middle II");
    enter(tax("Middle I"), "3");
    enter(tax("Middle II"), "4");
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    release();
    await waitFor(() => expect(within(planets()!).getAllByText("observed")).toHaveLength(2));
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
