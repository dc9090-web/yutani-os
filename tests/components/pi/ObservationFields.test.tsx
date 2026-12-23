import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { ObservationFields } from "../../../src/app/pi/ObservationFields.js";
import { indexProducts } from "../../../src/lib/pi/planner/fit.js";
import type { ObservationWrite } from "../../../src/lib/pi/planner/observations.js";
import type { PiObservations } from "../../../src/lib/pi/types.js";
import { PLANET_AB, PRODUCTS, RA, RB } from "../../pi/planner/fixtures.js";
import { NO_OBSERVATIONS } from "./support.js";

const onSave = vi.fn<(write: ObservationWrite) => Promise<string | null>>();
const onForget = vi.fn<(row: string) => void>();
const fields = (observations: PiObservations = NO_OBSERVATIONS) => (
  <ObservationFields planet={{ id: 301, typeId: PLANET_AB, index: 1 }} name="Poor I" raws={[RA, RB]} index={indexProducts(PRODUCTS)} observations={observations} onSave={onSave} onUnsaved={() => {}} onForget={onForget} />
);
const show = (observations?: PiObservations) => render(fields(observations));

const office = () => screen.getByRole("group", { name: "Customs office, Poor I" });
const tax = () => within(office()).getByLabelText("Customs tax");
const npc = () => within(office()).getByRole("checkbox", { name: "NPC office" });
const raw = () => screen.getByRole("group", { name: "Raw A, Poor I" });
const field = (label: string) => within(raw()).getByLabelText(new RegExp(`^${label}`));
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
/** The window losing the focus: the browser blurs the field, which stays the active element. */
const switchWindow = (el: HTMLElement) => act(async () => { el.focus(); fireEvent.blur(el); });
/** Leaves the field, and the saves it started, behind. */
const leave = (el: HTMLElement, to: HTMLElement | null = null) => act(async () => { fireEvent.blur(el, { relatedTarget: to }); });

const reading = { planetId: 301, typeId: RA, unitsPerHour: 15_560, heads: 10, programHours: 72 };
const withReading: PiObservations = { planets: [], resources: [reading] };
const withTax: PiObservations = { planets: [{ planetId: 301, customsTax: 0.07, npcOffice: false }], resources: [] };

beforeEach(() => { onForget.mockReset(); onSave.mockReset().mockResolvedValue(null); });

describe("ObservationFields: customs office", () => {
  it("shows the stored tax as a percentage and sends nothing when it is left as it was", async () => {
    show(withTax);
    expect(tax()).toHaveValue("7");
    await leave(tax());
    type(tax(), "7.0");
    await leave(tax());
    expect(onSave).not.toHaveBeenCalled();
    expect(tax()).toHaveValue("7");
  });

  it("saves on Enter, and not again on the blur that follows", async () => {
    show();
    type(tax(), "5");
    expect(onSave).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.keyDown(tax(), { key: "Enter" });
      fireEvent.blur(tax());
    });
    expect(onSave.mock.calls).toEqual([[{ kind: "planet", planetId: 301, value: { customsTax: 0.05, npcOffice: false } }]]);
  });

  it.each(["250", "-1", "abc", "1,5", "7,5", "0,5", "0,075", "0,050"])("marks %j and does not send it", async (value) => {
    show(withTax);
    type(tax(), value);
    await leave(tax());
    expect(tax()).toHaveAttribute("aria-invalid", "true");
    expect(tax()).toHaveValue(value);
    expect(office()).toHaveTextContent("Customs tax must be 0–100%");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("clears the reading when emptied, and only when there is one", async () => {
    const { rerender } = show();
    type(tax(), "");
    await leave(tax());
    expect(onSave).not.toHaveBeenCalled();
    rerender(fields(withTax));
    type(tax(), "");
    await leave(tax());
    expect(onSave).toHaveBeenCalledWith({ kind: "planet", planetId: 301, value: null });
  });

  it("sends an NPC office, then shows its 17% in a disabled field", async () => {
    const { rerender } = show();
    await act(async () => { fireEvent.click(npc()); });
    expect(onSave).toHaveBeenCalledWith({ kind: "planet", planetId: 301, value: { customsTax: 0.17, npcOffice: true } });
    rerender(fields({ planets: [{ planetId: 301, customsTax: 0.17, npcOffice: true }], resources: [] }));
    expect(npc()).toBeChecked();
    expect(tax()).toHaveValue("17");
    expect(tax()).toBeDisabled();
    // Nobody read a player's rate, so the planet goes back to the assumed one.
    await act(async () => { fireEvent.click(npc()); });
    expect(onSave).toHaveBeenLastCalledWith({ kind: "planet", planetId: 301, value: null });
  });

  it("is busy while saving", async () => {
    let answer = (_: string | null) => {};
    onSave.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    show();
    type(tax(), "5");
    await leave(tax());
    expect(office()).toHaveAttribute("aria-busy", "true");
    await act(async () => answer(null));
    expect(office()).not.toHaveAttribute("aria-busy");
  });

  it("keeps what was typed when a save fails, and tries again on the next blur", async () => {
    onSave.mockResolvedValueOnce("the server answered 500");
    show(withTax);
    type(tax(), "5");
    await leave(tax());
    expect(within(office()).getByRole("alert")).toHaveTextContent("Could not save: the server answered 500");
    expect(tax()).toHaveValue("5");
    await leave(tax());
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(within(office()).queryByRole("alert")).toBeNull();
  });

  it("does not save when the window loses the focus with the field still active", async () => {
    show(withTax);
    type(tax(), "5");
    await switchWindow(tax());
    type(tax(), "");
    await switchWindow(tax());
    expect(onSave).not.toHaveBeenCalled();
  });

  it("sends the stored value again when it is typed back during a save", async () => {
    let answer = (_: string | null) => {};
    onSave.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    const { rerender } = show(withTax);
    type(tax(), "5");
    await leave(tax());
    type(tax(), "7");
    await leave(tax());
    expect(onSave).toHaveBeenLastCalledWith({ kind: "planet", planetId: 301, value: { customsTax: 0.07, npcOffice: false } });
    await act(async () => answer(null));
    rerender(fields(withTax));
    expect(tax()).toHaveValue("7");
  });

  it("clears a first reading that is emptied during its save", async () => {
    onSave.mockReturnValueOnce(new Promise(() => {}));
    show();
    type(tax(), "5");
    await leave(tax());
    type(tax(), "");
    await leave(tax());
    expect(onSave).toHaveBeenLastCalledWith({ kind: "planet", planetId: 301, value: null });
  });

  it("drops the error once the stored value is back", async () => {
    onSave.mockResolvedValueOnce("the server answered 500");
    show(withTax);
    type(tax(), "5");
    await leave(tax());
    type(tax(), "7");
    await leave(tax());
    expect(within(office()).queryByRole("alert")).toBeNull();
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("says which taxes it takes", () => {
    show();
    expect(tax()).toHaveAccessibleDescription("%");
    type(tax(), "250");
    expect(tax()).toHaveAccessibleDescription("% Customs tax must be 0–100%");
  });

  it("puts the NPC tick back when its save fails", async () => {
    onSave.mockResolvedValueOnce("the server answered 500");
    show();
    await act(async () => { fireEvent.click(npc()); });
    expect(npc()).not.toBeChecked();
    expect(within(office()).getByRole("alert")).toHaveTextContent("Could not save");
  });
});

describe("ObservationFields: extraction", () => {
  it("saves the three fields together, once all are valid", async () => {
    show();
    type(field("Units per hour"), "15560");
    await leave(field("Units per hour"));
    expect(within(raw()).getByText("Not saved yet: fill in all three")).toBeInTheDocument();
    type(field("Heads"), "10");
    await leave(field("Heads"));
    expect(onSave).not.toHaveBeenCalled();
    type(field("Program"), "72");
    await leave(field("Program"));
    expect(onSave.mock.calls).toEqual([[{ kind: "resource", planetId: 301, typeId: RA, value: { unitsPerHour: 15_560, heads: 10, programHours: 72 } }]]);
  });

  it("does not save a half-changed reading while the row still has the focus", async () => {
    show(withReading);
    type(field("Units per hour"), "8000");
    await leave(field("Units per hour"), field("Heads"));
    expect(onSave).not.toHaveBeenCalled();
    type(field("Heads"), "5");
    await leave(field("Heads"));
    expect(onSave.mock.calls).toEqual([[{ kind: "resource", planetId: 301, typeId: RA, value: { unitsPerHour: 8000, heads: 5, programHours: 72 } }]]);
  });

  it.each([["Heads", "0"], ["Heads", "11"], ["Heads", "2.5"], ["Program", "0"], ["Program", "337"], ["Units per hour", "-5"], ["Units per hour", "0"], ["Units per hour", "lots"]])(
    "marks %s %j and does not send it", async (label, value) => {
      show(withReading);
      type(field(label), value);
      await leave(field(label));
      expect(field(label)).toHaveAttribute("aria-invalid", "true");
      expect(raw().querySelectorAll("[aria-invalid]")).toHaveLength(1);
      expect(onSave).not.toHaveBeenCalled();
      expect(raw()).toHaveTextContent("= 1,556 per head per hour at a 3-day program");
    });

  it("does not save, or delete, a reading when the window loses the focus halfway", async () => {
    show(withReading);
    type(field("Units per hour"), "8000");
    await switchWindow(field("Units per hour"));
    type(field("Units per hour"), "");
    await switchWindow(field("Units per hour"));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("sends the stored reading again when it is typed back during a save", async () => {
    onSave.mockReturnValueOnce(new Promise(() => {}));
    show(withReading);
    type(field("Units per hour"), "8000");
    await leave(field("Units per hour"));
    type(field("Units per hour"), "15560");
    await leave(field("Units per hour"));
    expect(onSave).toHaveBeenLastCalledWith({ kind: "resource", planetId: 301, typeId: RA, value: { unitsPerHour: 15_560, heads: 10, programHours: 72 } });
  });

  it("drops the error once the stored reading is back", async () => {
    onSave.mockResolvedValueOnce("the server answered 500");
    show(withReading);
    type(field("Heads"), "5");
    await leave(field("Heads"));
    expect(within(raw()).getByRole("alert")).toBeInTheDocument();
    type(field("Heads"), "10");
    await leave(field("Heads"));
    expect(within(raw()).queryByRole("alert")).toBeNull();
  });

  it.each([
    ["Units per hour", "0", "Units per hour must be a number above 0"],
    ["Heads", "11", "Heads must be a whole number, 1–10"],
    ["Program", "400", "Program must be 1–336 hours"],
  ])("says what %s takes", (label, value, note) => {
    show(withReading);
    expect(field(label)).not.toHaveAccessibleDescription();
    type(field(label), value);
    expect(field(label)).toHaveAccessibleDescription(note);
  });

  it.each(["12,345", "12 345", "12\u00a0345", " 12345 "])("reads %j as 12345", async (value) => {
    show(withReading);
    type(field("Units per hour"), value);
    expect(field("Units per hour")).not.toHaveAttribute("aria-invalid");
    await leave(field("Units per hour"));
    expect(onSave.mock.calls[0]![0]).toMatchObject({ value: { unitsPerHour: 12_345 } });
  });

  it("reads several groups", async () => {
    show(withReading);
    type(field("Units per hour"), "1,234,567");
    await leave(field("Units per hour"));
    expect(onSave.mock.calls[0]![0]).toMatchObject({ value: { unitsPerHour: 1_234_567 } });
  });

  it.each(["12,34", "1,5", "7,5", "0,5", "0,075", "0,050", "0 075", "012,345", "1,2345", "12 34"])("does not guess at %j", async (value) => {
    show(withReading);
    type(field("Units per hour"), value);
    await leave(field("Units per hour"));
    expect(field("Units per hour")).toHaveAttribute("aria-invalid", "true");
    expect(raw()).toHaveTextContent("Units per hour must be a number above 0");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("clears the reading when the units are emptied", async () => {
    show(withReading);
    type(field("Units per hour"), "");
    await leave(field("Units per hour"));
    expect(onSave.mock.calls).toEqual([[{ kind: "resource", planetId: 301, typeId: RA, value: null }]]);
  });

  it("shows the rate a reading comes to, and none without one", () => {
    show(withReading);
    expect(raw()).toHaveTextContent("= 1,556 per head per hour at a 3-day program");
    expect(screen.getByRole("group", { name: "Raw B, Poor I" })).not.toHaveTextContent("per head per hour at");
  });

  it("shows a colony's reading in place of the fields, and leaves the other resources theirs", () => {
    show({ planets: [], resources: [{ planetId: 301, typeId: RA, unitsPerHour: 9000, heads: 4, programHours: 72, colony: { characterName: "Ann" } }] });
    expect(raw()).toHaveTextContent("Raw A2,250 per head per hour at 3 days · from Ann's colony");
    expect(within(raw()).queryAllByRole("textbox")).toEqual([]);
    expect(within(screen.getByRole("group", { name: "Raw B, Poor I" })).getAllByRole("textbox")).toHaveLength(3);
  });

  it("keeps a failed reading in the fields", async () => {
    onSave.mockResolvedValueOnce("unknown planet or resource");
    show(withReading);
    type(field("Units per hour"), "9000");
    await leave(field("Units per hour"));
    expect(within(raw()).getByRole("alert")).toHaveTextContent("Could not save: unknown planet or resource");
    expect(field("Units per hour")).toHaveValue("9000");
    expect(raw()).toHaveTextContent("= 1,556 per head per hour");
  });

  it("keeps what is typed while an earlier save is under way", async () => {
    let answer = (_: string | null) => {};
    onSave.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    show(withReading);
    type(field("Units per hour"), "9000");
    await leave(field("Units per hour"));
    type(field("Units per hour"), "9500");
    await act(async () => answer(null));
    expect(field("Units per hour")).toHaveValue("9500");
  });
});
