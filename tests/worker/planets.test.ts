import { describe, it, expect, vi } from "vitest";
import { createPlanetsJob, planetsJob, PLANETS_INTERVAL_MS, PLANETS_RETRY_MS, type PlanetsJobDeps } from "../../src/worker/jobs/planets.js";
import type { ColonyWrite } from "../../src/lib/db/pi-colonies.js";
import { PLANETS_SCOPE } from "../../src/lib/auth/sso.js";
import { EsiError } from "../../src/lib/esi/client.js";
import { esiFixture } from "../fixtures/esi.js";

const CID = 669539978;
const LIST = `/characters/${CID}/planets`;

interface Detail { pins: { extractor_details?: { cycle_time?: number } }[] }

function harness(scopes: string[] = [PLANETS_SCOPE], detail: Detail = esiFixture("planet-detail"), list: unknown = esiFixture("planets")) {
  const writes: { characterId: number; colonies: ColonyWrite[] }[] = [];
  const paths: string[] = [];
  const deps: PlanetsJobDeps = {
    getCharacter: async () => ({ scopes }),
    replaceColonies: async (characterId, colonies) => { writes.push({ characterId, colonies }); return 14; },
  };
  const esi = {
    get: vi.fn(async (path: string, _opts?: unknown) => {
      paths.push(path);
      if (path === LIST) return { data: list };
      if (path.startsWith(`${LIST}/`)) return { data: detail };
      throw new Error(`unexpected ${path}`);
    }),
  };
  const run = () => createPlanetsJob(deps).run({ characterId: CID, esi: esi as never });
  return { run, esi, writes, paths };
}

describe("planets job", () => {
  it("is a half-hourly character job that retries in 15 minutes", () => {
    expect(planetsJob.name).toBe("planets");
    expect(planetsJob.intervalMs).toBe(PLANETS_INTERVAL_MS);
    expect(PLANETS_INTERVAL_MS).toBe(30 * 60 * 1000);
    expect(planetsJob.retryMs).toBe(PLANETS_RETRY_MS);
    expect(PLANETS_RETRY_MS).toBe(15 * 60 * 1000);
  });
  it("makes no request and writes nothing without the scope", async () => {
    const h = harness([]);
    expect(await h.run()).toBe(0);
    expect(h.paths).toEqual([]);
    expect(h.writes).toEqual([]);
  });
  it("asks for the list and then each colony, as the character", async () => {
    const h = harness();
    expect(await h.run()).toBe(14);
    expect(h.paths).toEqual([LIST, `${LIST}/40161465`, `${LIST}/40161472`]);
    for (const call of h.esi.get.mock.calls) expect(call[1]).toEqual({ characterId: CID });
  });
  it("writes the list fields and the mapped buildings", async () => {
    const h = harness();
    await h.run();
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0].characterId).toBe(CID);
    const [barren, gas] = h.writes[0].colonies;
    expect(barren).toMatchObject({
      planetId: 40161465, solarSystemId: 30002537, planetType: "barren", upgradeLevel: 4,
      lastUpdate: new Date("2026-12-20T18:12:44Z"),
    });
    expect(gas).toMatchObject({ planetId: 40161472, planetType: "gas", upgradeLevel: 3 });

    const [command, extractor, factory, detailFactory, launchpad, idle] = barren.pins;
    const none = {
      schematicId: null, productTypeId: null, qtyPerCycle: null, cycleSeconds: null, heads: null,
      installTime: null, expiryTime: null, lastCycleStart: null, contents: [],
    };
    expect(command).toEqual({ ...none, pinId: 1040000000001, typeId: 2524 });
    expect(extractor).toEqual({
      ...none, pinId: 1040000000002, typeId: 2848, productTypeId: 2267, qtyPerCycle: 1200,
      cycleSeconds: 7200, heads: 3, installTime: new Date("2026-12-22T09:00:00Z"),
      expiryTime: new Date("2026-12-25T09:00:00Z"), lastCycleStart: new Date("2026-12-23T09:00:00Z"),
    });
    expect(factory).toMatchObject({ schematicId: 126, lastCycleStart: new Date("2026-12-23T08:30:00Z") });
    expect(detailFactory.schematicId).toBe(127);
    expect(launchpad.contents).toEqual([{ typeId: 2267, amount: 4500 }, { typeId: 2398, amount: 120 }]);
    expect(idle).toEqual({ ...none, pinId: 1040000000006, typeId: 2848 });
  });
  it("stores a cycle time given in minutes as seconds", async () => {
    const detail = esiFixture<Detail>("planet-detail");
    detail.pins[1].extractor_details!.cycle_time = 30;
    const h = harness([PLANETS_SCOPE], detail);
    await h.run();
    expect(h.writes[0].colonies[0].pins[1].cycleSeconds).toBe(1800);
  });
  it.each([[899, 53_940], [900, 900]])("stores a cycle time of %i as %i seconds", async (given, stored) => {
    const detail = esiFixture<Detail>("planet-detail");
    detail.pins[1].extractor_details!.cycle_time = given;
    const h = harness([PLANETS_SCOPE], detail);
    await h.run();
    expect(h.writes[0].colonies[0].pins[1].cycleSeconds).toBe(stored);
  });
  it("writes an empty list when there are no colonies, so the check is stamped", async () => {
    const h = harness([PLANETS_SCOPE], esiFixture("planet-detail"), []);
    await h.run();
    expect(h.paths).toEqual([LIST]);
    expect(h.writes).toEqual([{ characterId: CID, colonies: [] }]);
  });
  it("rejects and writes nothing when a colony request fails", async () => {
    const h = harness();
    h.esi.get.mockImplementation(async (path: string) => {
      if (path === LIST) return { data: esiFixture("planets") };
      if (path.endsWith("/40161465")) return { data: esiFixture("planet-detail") };
      throw new EsiError(500, path, "boom");
    });
    await expect(h.run()).rejects.toBeInstanceOf(EsiError);
    expect(h.writes).toEqual([]);
  });
});
