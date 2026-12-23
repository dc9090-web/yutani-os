import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import type { Pool } from "pg";
import { resetDb, resetSde } from "../db/helpers.js";
import { PLANETS_SCOPE } from "../../src/lib/auth/sso.js";
import { upsertCharacter } from "../../src/lib/db/characters.js";
import { createTag, setCharacterTags } from "../../src/lib/db/tags.js";
import { closePool } from "../../src/lib/db/client.js";
import { getPlanetsById, getTypeGroups } from "../../src/lib/db/pi.js";
import { replaceColonies, type ColonyPinRow, type ColonyWrite } from "../../src/lib/db/pi-colonies.js";
import { writeObservation } from "../../src/lib/db/pi-observations.js";
import { loadPiColonies, loadPiObservations } from "../../src/lib/pages/pi.js";
import { importSde } from "../../src/lib/sde/import.js";
import { FIXTURE_ZIP } from "../sde/fixture.js";

const ZED = 1; // added first, so only a sort by name puts Ann ahead
const ANN = 2;
const TAMA = 30002813;
const TAMA_IV = 40178000;
const TAMA_II = 40178001;
const COMMAND = 2524, FACTORY = 2473, ADVANCED = 2474, LAUNCHPAD = 2544, STORAGE = 2541, ECU = 2848;
const WATER = 3645, ELECTROLYTES = 2390, AQUEOUS = 2268, IONIC = 2309;
const MAKES_WATER = 121, MAKES_ELECTROLYTES = 123, UNKNOWN_SCHEMATIC = 9999;

let pool: Pool;
beforeAll(async () => {
  pool = await resetDb();
  await resetSde(pool);
  await importSde(FIXTURE_ZIP, pool);
  await pool.query("TRUNCATE sde_planets");
  await pool.query("INSERT INTO sde_solar_systems (id, name, security_status) VALUES ($1, 'Tama', 0.3)", [TAMA]);
  await pool.query(
    "INSERT INTO sde_planets (id, solar_system_id, type_id, celestial_index) VALUES ($1, $3, 2016, 4), ($2, $3, 13, 2)",
    [TAMA_IV, TAMA_II, TAMA]);
  // The fixture has no buildings. Command centers are unpublished, as in the game data.
  for (const [id, group] of [[COMMAND, 1027], [FACTORY, 1028], [ADVANCED, 1028], [STORAGE, 1029], [LAUNCHPAD, 1030], [ECU, 1063]] as const) {
    await pool.query(
      "INSERT INTO sde_types (id, group_id, name, published) VALUES ($1, $2, $3, $4)",
      [id, group, `Building ${id}`, id !== COMMAND]);
  }
}, 120_000);
beforeEach(async () => {
  await pool.query("TRUNCATE characters, character_tags, pi_planet_observations, pi_resource_observations CASCADE");
  await upsertCharacter({ id: ZED, name: "Zed", refreshTokenEnc: "enc", scopes: [] });
  await upsertCharacter({ id: ANN, name: "Ann", refreshTokenEnc: "enc", scopes: [PLANETS_SCOPE] });
});
afterAll(closePool);

let pinId = 0;
const pin = (typeId: number, over: Partial<ColonyPinRow> = {}): ColonyPinRow => ({
  pinId: ++pinId, typeId, schematicId: null, productTypeId: null, qtyPerCycle: null, cycleSeconds: null,
  heads: null, installTime: null, expiryTime: null, lastCycleStart: null, contents: [], ...over,
});
const INSTALLED = "2026-12-20T00:00:00.000Z";
const EXPIRES = "2026-12-23T00:00:00.000Z";
/** Pays out 170973 units in 72 hours. */
const ecu = (productTypeId: number, over: Partial<ColonyPinRow> = {}) => pin(ECU, {
  productTypeId, qtyPerCycle: 1200, cycleSeconds: 7200, heads: 5,
  installTime: new Date(INSTALLED), expiryTime: new Date(EXPIRES), ...over,
});
const colony = (over: Partial<ColonyWrite> = {}): ColonyWrite => ({
  planetId: TAMA_IV, solarSystemId: TAMA, planetType: "barren", upgradeLevel: 4,
  lastUpdate: new Date("2026-12-21T10:00:00Z"), pins: [], ...over,
});

describe("game data for colonies", () => {
  it("knows the group of unpublished types and leaves unknown ones out", async () => {
    expect(await getTypeGroups([COMMAND, ECU, 999_999])).toEqual(new Map([[COMMAND, 1027], [ECU, 1063]]));
  });

  it("finds planets by id", async () => {
    expect(await getPlanetsById([TAMA_IV, 1])).toEqual([{ id: TAMA_IV, systemId: TAMA, typeId: 2016, index: 4 }]);
  });
});

describe("loadPiColonies", () => {
  it("lists every character by name with their slots, scope and last check", async () => {
    await pool.query("INSERT INTO character_skills (character_id, skill_id, active_level, trained_level, skillpoints) VALUES ($1, 2495, 4, 4, 0)", [ANN]);
    await replaceColonies(ANN, []);
    const { characters, colonies } = await loadPiColonies();
    expect(characters).toEqual([
      { id: ANN, name: "Ann", planets: 5, hasScope: true, checkedAt: expect.stringMatching(/^\d{4}-.*Z$/) },
      { id: ZED, name: "Zed", planets: 1, hasScope: false, checkedAt: null },
    ]);
    expect(colonies).toEqual([]);
  });

  it("lists only the characters tagged PI once anyone is, in whatever case the tag is written", async () => {
    const tag = await createTag("pi");
    await setCharacterTags(ANN, [tag.id]);
    expect((await loadPiColonies()).characters.map((c) => c.name)).toEqual(["Ann"]);
  });

  it("keeps an untagged character that runs a colony", async () => {
    const [tag, other] = [await createTag("PI"), await createTag("Mining")];
    await setCharacterTags(ANN, [tag.id]);
    await setCharacterTags(ZED, [other.id]);
    expect((await loadPiColonies()).characters.map((c) => c.name)).toEqual(["Ann"]);
    await replaceColonies(ZED, [colony()]);
    expect((await loadPiColonies()).characters.map((c) => c.name)).toEqual(["Ann", "Zed"]);
  });

  it("lists everyone while only other tags are in use", async () => {
    await setCharacterTags(ZED, [(await createTag("Mining")).id]);
    expect((await loadPiColonies()).characters.map((c) => c.name)).toEqual(["Ann", "Zed"]);
  });

  it("names a colony's planet, system and type", async () => {
    await replaceColonies(ANN, [colony()]);
    expect((await loadPiColonies()).colonies).toEqual([{
      characterId: ANN, characterName: "Ann", planetId: TAMA_IV, planetName: "Tama IV", planetType: "Barren",
      systemId: TAMA, systemName: "Tama", security: 0.3, ccLevel: 4, lastUpdate: "2026-12-21T10:00:00.000Z",
      extractors: [], factories: [], stock: [],
    }]);
  });

  it("falls back to ids for a planet and system the game data does not have", async () => {
    await replaceColonies(ANN, [colony({ planetId: 77, solarSystemId: 88 })]);
    expect((await loadPiColonies()).colonies[0]).toMatchObject({ planetName: "Planet 77", systemName: "System 88", security: null });
  });

  it("orders colonies by character, then planet name", async () => {
    await replaceColonies(ZED, [colony()]);
    await replaceColonies(ANN, [colony(), colony({ planetId: TAMA_II })]);
    expect((await loadPiColonies()).colonies.map((c) => `${c.characterName}: ${c.planetName}`)).toEqual(["Ann: Tama II", "Ann: Tama IV", "Zed: Tama IV"]);
  });

  it("reads extractors, with or without a program", async () => {
    await replaceColonies(ANN, [colony({ pins: [ecu(AQUEOUS), pin(ECU), pin(COMMAND), pin(LAUNCHPAD)] })]);
    expect((await loadPiColonies()).colonies[0]!.extractors).toEqual([
      { productTypeId: AQUEOUS, heads: 5, qtyPerCycle: 1200, cycleSeconds: 7200, installAt: INSTALLED, expiryAt: EXPIRES },
      { productTypeId: null, heads: 0, qtyPerCycle: null, cycleSeconds: null, installAt: null, expiryAt: null },
    ]);
  });

  it("groups factories by what they make, those without a known schematic together", async () => {
    const makes = (schematicId: number | null, typeId = FACTORY) => pin(typeId, { schematicId });
    await replaceColonies(ANN, [colony({
      pins: [makes(MAKES_WATER), makes(MAKES_ELECTROLYTES), makes(MAKES_WATER, ADVANCED), makes(UNKNOWN_SCHEMATIC), makes(null), pin(STORAGE)],
    })]);
    const { factories } = (await loadPiColonies()).colonies[0]!;
    expect(factories).toHaveLength(3);
    expect(factories).toEqual(expect.arrayContaining([
      { outputTypeId: WATER, count: 2 }, { outputTypeId: ELECTROLYTES, count: 1 }, { outputTypeId: null, count: 2 },
    ]));
  });

  it("sums the stock of every building, by type id", async () => {
    await replaceColonies(ANN, [colony({
      pins: [
        pin(LAUNCHPAD, { contents: [{ typeId: WATER, amount: 100 }, { typeId: AQUEOUS, amount: 7 }] }),
        pin(STORAGE, { contents: [{ typeId: WATER, amount: 20 }] }),
        pin(FACTORY, { contents: [{ typeId: AQUEOUS, amount: 3 }] }),
      ],
    })]);
    expect((await loadPiColonies()).colonies[0]!.stock).toEqual([{ typeId: AQUEOUS, amount: 10 }, { typeId: WATER, amount: 120 }]);
  });
});

describe("loadPiObservations with colonies", () => {
  const typed = { unitsPerHour: 9000, heads: 4, programHours: 72 };

  it("puts a colony's reading in the place of a typed one, and keeps the others", async () => {
    await writeObservation({ kind: "planet", planetId: TAMA_IV, value: { customsTax: 0.05, npcOffice: false } });
    for (const [planetId, typeId] of [[TAMA_IV, AQUEOUS], [TAMA_IV, IONIC], [TAMA_II, AQUEOUS]] as const) {
      await writeObservation({ kind: "resource", planetId, typeId, value: typed });
    }
    await replaceColonies(ANN, [colony({ pins: [ecu(AQUEOUS)] })]);

    const { planets, resources } = await loadPiObservations((await loadPiColonies()).colonies);
    expect(planets).toEqual([{ planetId: TAMA_IV, customsTax: 0.05, npcOffice: false }]);
    expect(resources).toHaveLength(3);
    expect(resources).toEqual(expect.arrayContaining([
      { planetId: TAMA_IV, typeId: AQUEOUS, unitsPerHour: 170_973 / 72, heads: 5, programHours: 72, colony: { characterName: "Ann" } },
      { planetId: TAMA_IV, typeId: IONIC, ...typed },
      { planetId: TAMA_II, typeId: AQUEOUS, ...typed },
    ]));
  });

  it("adds a colony's reading where nothing was typed", async () => {
    await replaceColonies(ANN, [colony({ pins: [ecu(AQUEOUS)] })]);
    expect((await loadPiObservations((await loadPiColonies()).colonies)).resources).toMatchObject([{ typeId: AQUEOUS, colony: { characterName: "Ann" } }]);
    expect((await loadPiObservations()).resources).toEqual([]);
  });
});
