import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { isPublicPath } from "../../src/proxy.js";
import { DEFAULT_SETTINGS } from "../../src/lib/pi/planner/settings.js";

const { savePlannerSettings, clearPlannerSettings } = vi.hoisted(() => ({
  savePlannerSettings: vi.fn(), clearPlannerSettings: vi.fn(),
}));
vi.mock("../../src/lib/db/pi-settings.js", () => ({ savePlannerSettings, clearPlannerSettings }));

const { PUT } = await import("../../src/app/api/pi/settings/route.js");

const raw = (body: string) =>
  new NextRequest("https://eve.example.com/api/pi/settings", {
    method: "PUT", body, headers: { "content-type": "application/json" },
  });
const put = (body: unknown) => raw(JSON.stringify(body));

beforeEach(() => vi.resetAllMocks());

describe("PUT /api/pi/settings", () => {
  it("is not a public path", () => expect(isPublicPath("/api/pi/settings")).toBe(false));

  it("stores what parseSettings accepts and answers with it", async () => {
    const res = await PUT(put({ resetDays: 7, lowsecTax: -3 }));
    expect(res.status).toBe(200);
    expect(savePlannerSettings).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, resetDays: 7 });
    expect(await res.json()).toEqual({ ...DEFAULT_SETTINGS, resetDays: 7 });
  });

  it("clears on null and answers with the defaults", async () => {
    const res = await PUT(put(null));
    expect(clearPlannerSettings).toHaveBeenCalledOnce();
    expect(await res.json()).toEqual(DEFAULT_SETTINGS);
  });

  it("400s broken JSON and anything that is not an object, touching nothing", async () => {
    for (const req of [raw("{nope"), put([1]), put("x"), put(3)]) {
      const res = await PUT(req);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid settings" });
    }
    expect(savePlannerSettings).not.toHaveBeenCalled();
    expect(clearPlannerSettings).not.toHaveBeenCalled();
  });
});
