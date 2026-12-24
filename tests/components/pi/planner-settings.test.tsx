import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { PiPlanner } from "../../../src/app/pi/PiPlanner.js";
import { DEFAULT_SETTINGS } from "../../../src/lib/pi/planner/settings.js";
import { plannerCharacter } from "../../pi/planner/fixtures.js";
import { KEY, market, NO_OBSERVATIONS, show, stubSettings } from "./support.js";

const orders = () => screen.getByRole("radio", { name: "Orders" });
const resetEvery = () => screen.getByLabelText("Reset every");
const type = (value: string) => fireEvent.change(resetEvery(), { target: { value } });
const notice = () => screen.queryByText("Settings not saved");
const failing = async () => new Response(null, { status: 500 });
const row = (resetDays: number) => ({ ...DEFAULT_SETTINGS, resetDays });

/** A save that failed stays current for later pages, and so for later tests: one that lands ends that. */
async function saveOnceMore(settle: () => Promise<void>) {
  type("4");
  await settle();
  expect(notice()).toBeNull();
}

beforeEach(() => localStorage.clear());

describe("the planner's settings", () => {
  it("renders the stored settings at once", () => {
    const page = document.createElement("div");
    page.innerHTML = renderToString(
      <PiPlanner
        market={market} characters={[plannerCharacter(1, "Alice")]} systems={[]} observations={NO_OBSERVATIONS} coloniesPerDay={null}
        savedSettings={{ ...DEFAULT_SETTINGS, selling: "orders" }} loadedAt={1}
      />,
    );
    expect(page.querySelector('input[value="orders"]')).toHaveAttribute("checked");
    expect(page.querySelector('input[value="instant"]')).not.toHaveAttribute("checked");
  });

  it("saves every change", async () => {
    const { saved } = stubSettings();
    show();
    fireEvent.click(orders());
    expect((await saved()).selling).toBe("orders");
    expect(notice()).toBeNull();
  });

  it("keeps the change when saving fails", async () => {
    let answer = failing;
    const { settle } = stubSettings(() => answer());
    show();
    fireEvent.click(orders());
    await settle();
    expect(notice()).toHaveAttribute("role", "status");
    expect(orders()).toBeChecked();
    answer = async () => Response.json({});
    type("5");
    await settle();
    expect(notice()).toBeNull();
    expect(orders()).toBeChecked();
  });

  it("treats a redirect to the login page as a failure", async () => {
    let answer = async () => ({ ok: true, redirected: true }) as Response;
    const { settle } = stubSettings(() => answer());
    show();
    fireEvent.click(orders());
    await settle();
    expect(notice()).toBeInTheDocument();
    answer = async () => Response.json({});
    await saveOnceMore(settle);
  });

  it("sends one save at a time, then only the newest", async () => {
    let release = () => {};
    let held: Promise<Response> | null = new Promise((done) => { release = () => done(Response.json({})); });
    const { bodies, settle } = stubSettings(() => {
      const answer = held ?? Promise.resolve(Response.json({}));
      held = null;
      return answer;
    });
    show();
    type("4");
    type("5");
    type("6");
    await settle();
    expect(bodies).toHaveLength(1);
    release();
    await settle();
    expect(bodies.map((b) => b!.resetDays)).toEqual([4, 6]);
  });

  it("carries the browser's settings over once", async () => {
    localStorage.setItem(KEY, '{"resetDays":7}');
    const { bodies, settle } = stubSettings();
    show();
    await settle();
    expect(bodies).toEqual([row(7)]);
    expect(resetEvery()).toHaveValue(7);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("keeps the browser's entry when the carry-over fails", async () => {
    localStorage.setItem(KEY, '{"resetDays":7}');
    let answer = failing;
    const { settle } = stubSettings(() => answer());
    show();
    await settle();
    expect(localStorage.getItem(KEY)).toBe('{"resetDays":7}');
    expect(resetEvery()).toHaveValue(7);
    expect(notice()).toBeInTheDocument();
    answer = async () => Response.json({});
    await saveOnceMore(settle);
  });

  it("drops the entry when the server has settings", async () => {
    localStorage.setItem(KEY, '{"resetDays":7}');
    const { bodies, settle } = stubSettings();
    show({ savedSettings: row(5) });
    await settle();
    expect(bodies).toEqual([]);
    expect(resetEvery()).toHaveValue(5);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it.each(["{broken", "7", "[1]"])("drops an entry that is no object: %s", async (raw) => {
    localStorage.setItem(KEY, raw);
    const { bodies, settle } = stubSettings();
    show();
    await settle();
    expect(bodies).toEqual([]);
    expect(resetEvery()).toHaveValue(3);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("resets", async () => {
    const { saved } = stubSettings();
    show({ savedSettings: row(7) });
    localStorage.setItem(KEY, '{"resetDays":9}');
    fireEvent.click(screen.getByRole("button", { name: "Reset to defaults" }));
    expect(await saved()).toBeNull();
    expect(resetEvery()).toHaveValue(3);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("keeps a carried-over setting through the Back button", async () => {
    localStorage.setItem(KEY, '{"resetDays":7}');
    const { settle } = stubSettings();
    const first = show({ loadedAt: 500 });
    await settle();
    first.unmount();
    show({ loadedAt: 500 });
    expect(resetEvery()).toHaveValue(7);
  });

  // Last: it leaves an edit made on a later page than the other tests load.
  it("survives the Back button", async () => {
    const { settle } = stubSettings();
    const first = show({ loadedAt: 1000 });
    type("7");
    await settle();
    first.unmount();
    const again = show({ loadedAt: 1000 });
    expect(resetEvery()).toHaveValue(7);
    again.unmount();
    show({ loadedAt: 2000, savedSettings: row(5) });
    expect(resetEvery()).toHaveValue(5);
  });
});
