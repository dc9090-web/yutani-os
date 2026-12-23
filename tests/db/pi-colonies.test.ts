import { describe, it, expect, beforeEach, afterAll } from "vitest";
import type { Pool } from "pg";
import { resetDb } from "./helpers.js";
import { closePool } from "../../src/lib/db/client.js";
import { upsertCharacter } from "../../src/lib/db/characters.js";
import { replaceColonies, getColonies, getColonyChecks, type ColonyWrite, type ColonyPinRow } from "../../src/lib/db/pi-colonies.js";

const CID = 669539978;
const OTHER = 90000001;
let pool: Pool;
beforeEach(async () => {
  pool = await resetDb();
  await upsertCharacter({ id: CID, name: "TrilliumONE", refreshTokenEnc: "enc", scopes: [] });
  await upsertCharacter({ id: OTHER, name: "Other", refreshTokenEnc: "enc", scopes: [] });
});
afterAll(closePool);

const bare: ColonyPinRow = {
  pinId: 1040000000001, typeId: 2524, schematicId: null, productTypeId: null, qtyPerCycle: null,
  cycleSeconds: null, heads: null, installTime: null, expiryTime: null, lastCycleStart: null, contents: [],
};
const extractor: ColonyPinRow = {
  pinId: 1040000000002, typeId: 2848, schematicId: null, productTypeId: 2267, qtyPerCycle: 1200,
  cycleSeconds: 7200, heads: 3, installTime: new Date("2026-12-22T09:00:00Z"),
  expiryTime: new Date("2026-12-25T09:00:00Z"), lastCycleStart: new Date("2026-12-23T09:00:00Z"), contents: [],
};
const factory: ColonyPinRow = { ...bare, pinId: 1040000000003, typeId: 2473, schematicId: 126 };
const launchpad: ColonyPinRow = {
  ...bare, pinId: 1040000000005, typeId: 2544,
  contents: [{ typeId: 2267, amount: 4500 }, { typeId: 2398, amount: 120 }],
};

const barren: ColonyWrite = {
  planetId: 40161465, solarSystemId: 30002537, planetType: "barren", upgradeLevel: 4,
  lastUpdate: new Date("2026-12-20T18:12:44Z"), pins: [bare, extractor, factory, launchpad],
};
const gas: ColonyWrite = {
  planetId: 40161472, solarSystemId: 30002537, planetType: "gas", upgradeLevel: 3,
  lastUpdate: new Date("2026-12-22T09:03:10Z"), pins: [bare],
};

const count = async (table: string): Promise<number> =>
  (await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;

describe("pi-colonies repo", () => {
  it("round-trips every field, ordered by character, planet and pin", async () => {
    await replaceColonies(OTHER, [gas]);
    // Written out of order so the ordering comes from the read.
    expect(await replaceColonies(CID, [gas, { ...barren, pins: [...barren.pins].reverse() }])).toBe(7); // 2 colonies + 5 pins
    expect(await getColonies()).toEqual([
      { characterId: OTHER, ...gas },
      { characterId: CID, ...barren },
      { characterId: CID, ...gas },
    ]);
  });
  it("removes a colony that is gone, with its pins", async () => {
    await replaceColonies(CID, [barren, gas]);
    await replaceColonies(CID, [gas]);
    expect(await getColonies()).toEqual([{ characterId: CID, ...gas }]);
    expect(await count("pi_colony_pins")).toBe(1);
  });
  it("records the check when there are no colonies", async () => {
    await replaceColonies(CID, [barren]);
    const before = (await getColonyChecks()).get(CID)!;
    expect(await replaceColonies(CID, [])).toBe(0);
    expect(await getColonies()).toEqual([]);
    const checks = await getColonyChecks();
    expect([...checks.keys()]).toEqual([CID]);
    expect(checks.get(CID)!.getTime()).toBeGreaterThan(before.getTime());
  });
  it("cascades all three tables when the character is deleted", async () => {
    await replaceColonies(CID, [barren]);
    await pool.query("DELETE FROM characters WHERE id = $1", [CID]);
    for (const t of ["pi_colonies", "pi_colony_pins", "pi_colony_checks"]) expect(await count(t)).toBe(0);
  });
  it("leaves another character's colonies alone", async () => {
    await replaceColonies(OTHER, [barren]);
    await replaceColonies(CID, [barren]);
    await replaceColonies(CID, []);
    expect(await getColonies()).toEqual([{ characterId: OTHER, ...barren }]);
  });
  it("keeps the old colonies when a write fails part way", async () => {
    await replaceColonies(CID, [barren]);
    await expect(replaceColonies(CID, [{ ...gas, pins: [bare, bare] }])).rejects.toThrow();
    expect(await getColonies()).toEqual([{ characterId: CID, ...barren }]);
  });
});
