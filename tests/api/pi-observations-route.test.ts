import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { isPublicPath } from "../../src/proxy.js";

const { getObservations, writeObservation, observationTargetExists } = vi.hoisted(() => ({
  getObservations: vi.fn(), writeObservation: vi.fn(), observationTargetExists: vi.fn(),
}));
vi.mock("../../src/lib/db/pi-observations.js", () => ({ getObservations, writeObservation, observationTargetExists }));

const { PUT } = await import("../../src/app/api/pi/observations/route.js");

const ALL = { planets: [{ planetId: 1, customsTax: 0.05, npcOffice: false }], resources: [] };
const raw = (body: string) =>
  new NextRequest("https://eve.example.com/api/pi/observations", {
    method: "PUT", body, headers: { "content-type": "application/json" },
  });
const put = (body: unknown) => raw(JSON.stringify(body));

beforeEach(() => {
  vi.resetAllMocks();
  getObservations.mockResolvedValue(ALL);
  writeObservation.mockResolvedValue(undefined);
  observationTargetExists.mockImplementation(async (w: { planetId: number }) => w.planetId === 1);
});

describe("PUT /api/pi/observations", () => {
  it("is not a public path, so the proxy asks for a session", () => {
    expect(isPublicPath("/api/pi/observations")).toBe(false);
  });

  it("saves and answers with every observation", async () => {
    const write = { kind: "planet", planetId: 1, value: { customsTax: 0.05, npcOffice: false } };
    const res = await PUT(put(write));
    expect(res.status).toBe(200);
    expect(writeObservation).toHaveBeenCalledWith(write);
    expect(await res.json()).toEqual(ALL);
  });

  it("clears and answers with every observation", async () => {
    const write = { kind: "resource", planetId: 1, typeId: 2268, value: null };
    const res = await PUT(put(write));
    expect(res.status).toBe(200);
    expect(writeObservation).toHaveBeenCalledWith(write);
    expect(await res.json()).toEqual(ALL);
  });

  it("400s a malformed body and invalid JSON, storing nothing", async () => {
    for (const req of [put({ kind: "planet", planetId: 1, value: { customsTax: 2.5, npcOffice: false } }), raw("{nope")]) {
      const res = await PUT(req);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: expect.any(String) });
    }
    expect(writeObservation).not.toHaveBeenCalled();
  });

  it("clears without asking whether the planet still exists", async () => {
    const write = { kind: "planet", planetId: 2, value: null };
    const res = await PUT(put(write));
    expect(res.status).toBe(200);
    expect(writeObservation).toHaveBeenCalledWith(write);
  });

  it("404s a value for an unknown planet, storing nothing", async () => {
    const res = await PUT(put({ kind: "planet", planetId: 2, value: { customsTax: 0.05, npcOffice: false } }));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(writeObservation).not.toHaveBeenCalled();
  });
});
