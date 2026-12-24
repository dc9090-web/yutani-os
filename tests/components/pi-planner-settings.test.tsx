import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { DEFAULT_SETTINGS, type PlannerSettings } from "../../src/lib/pi/planner/settings.js";

/** What the server had before the change. */
const OLD: PlannerSettings = { ...DEFAULT_SETTINGS, resetDays: 2 };

/** Each request waits for `answer`. */
let answers: ((ok: boolean) => void)[];
let sent: PlannerSettings[];
let usePlannerSettings: typeof import("../../src/app/pi/use-planner-settings.js")["usePlannerSettings"];

beforeEach(async () => {
  localStorage.clear();
  answers = [];
  sent = [];
  vi.stubGlobal("fetch", vi.fn((_url: string, init: RequestInit) => {
    sent.push(JSON.parse(init.body as string) as PlannerSettings);
    return new Promise((resolve) => answers.push((ok) => resolve({ ok, redirected: false })));
  }));
  // The queue of saves is module state: a fresh one for every test.
  vi.resetModules();
  ({ usePlannerSettings } = await import("../../src/app/pi/use-planner-settings.js"));
});

/** The page whose data was read at `loadedAt`, still saying `OLD`. */
const open = (loadedAt: number) => renderHook(() => usePlannerSettings(OLD, loadedAt));
const answer = (ok: boolean) => act(async () => { answers.shift()!(ok); });

describe("usePlannerSettings", () => {
  it("keeps a change across leaving and coming back while it is still being saved", async () => {
    const first = open(1);
    act(() => first.result.current.change({ ...OLD, resetDays: 7 }));
    first.unmount();

    const second = open(2);
    expect(second.result.current.settings.resetDays).toBe(7);
    await answer(true);
    expect(second.result.current.settings.resetDays).toBe(7);
    act(() => second.result.current.change({ ...second.result.current.settings, selling: "orders" }));
    expect(sent.at(-1)).toMatchObject({ resetDays: 7, selling: "orders" });
    await answer(true);

    // The same page's data again, after the save has landed.
    second.unmount();
    expect(open(2).result.current.settings).toMatchObject({ resetDays: 7, selling: "orders" });
  });

  it("keeps a change across leaving and coming back after its save failed", async () => {
    const first = open(1);
    act(() => first.result.current.change({ ...OLD, resetDays: 7 }));
    await answer(false);
    first.unmount();

    const second = open(2);
    expect(second.result.current.settings.resetDays).toBe(7);
    expect(second.result.current.failed).toBe(true);
    act(() => second.result.current.change({ ...second.result.current.settings, selling: "orders" }));
    expect(sent.at(-1)).toMatchObject({ resetDays: 7, selling: "orders" });
    await answer(true);
    second.unmount();
    expect(open(2).result.current.settings).toMatchObject({ resetDays: 7, selling: "orders" });
  });

  it("does not forget the later page when a change is made on an earlier one brought back", async () => {
    const later = open(2);
    act(() => later.result.current.change({ ...OLD, resetDays: 7 }));
    await answer(true);
    later.unmount();

    const earlier = open(1);
    act(() => earlier.result.current.change({ ...earlier.result.current.settings, selling: "orders" }));
    await answer(true);
    earlier.unmount();
    expect(open(2).result.current.settings).toMatchObject({ resetDays: 7, selling: "orders" });
  });

  it("takes what a later load says once everything is saved", async () => {
    const first = open(1);
    act(() => first.result.current.change({ ...OLD, resetDays: 7 }));
    await answer(true);
    first.unmount();
    expect(open(2).result.current.settings).toEqual(OLD);
  });
});
