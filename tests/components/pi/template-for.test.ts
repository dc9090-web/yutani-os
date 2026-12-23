import { describe, expect, it } from "vitest";
import { BARREN, templateName, templateOf, templatePlanet } from "../../../src/app/pi/template-for.js";
import { indexProducts } from "../../../src/lib/pi/planner/fit.js";
import { DEFAULT_SETTINGS } from "../../../src/lib/pi/planner/settings.js";
import type { SetupResult, SetupSpec } from "../../../src/lib/pi/planner/setups.js";
import { buildTables } from "../../../src/lib/pi/planner/view.js";
import { PA, PLANET_AB, plannerCharacter, SP2, XAB } from "../../pi/planner/fixtures.js";
import { GAS, TEMPERATE, templateMarket } from "./support.js";

const index = indexProducts(templateMarket.products);
const alice = plannerCharacter(1, "Alice");
const { setups } = buildTables(templateMarket, [alice], alice, DEFAULT_SETTINGS);
const setup = (id: string): SetupResult => setups.find((s) => s.spec.id === id)!;
const extraction = setup(`x:${PA}:${PLANET_AB}`);
const factory = setup(`f:${XAB}:1`);
const hightech: SetupSpec = { ...factory.spec, productId: SP2, needsHightechPlanet: true };

describe("templatePlanet", () => {
  const { buildings } = templateMarket;

  it("is the setup's own planet for extraction, the chosen one for a factory", () => {
    expect(templatePlanet(extraction.spec, GAS, buildings)).toBe(PLANET_AB);
    expect(templatePlanet(factory.spec, GAS, buildings)).toBe(GAS);
  });

  it("is Barren for a high-tech setup when the chosen type lacks the plant", () => {
    expect(templatePlanet(hightech, GAS, buildings)).toBe(BARREN);
    expect(templatePlanet(hightech, 9999, buildings)).toBe(BARREN);
    expect(templatePlanet(hightech, TEMPERATE, buildings)).toBe(TEMPERATE);
  });
});

describe("templateName", () => {
  it("says the kind, the product, the planet and the level", () => {
    const { planetTypes } = templateMarket;
    expect(templateName(extraction.spec, index, planetTypes, GAS, 5)).toBe("Yutani · Extract Processed A · Gas · L5");
    expect(templateName(factory.spec, index, planetTypes, BARREN, 4)).toBe("Yutani · Factory Refined AB · Barren · L4");
  });
});

describe("templateOf", () => {
  const read = (text: string | null) => JSON.parse(text!) as { Cmt: string; CmdCtrLv: number; Pln: number; P: { H: number }[] };

  it("writes the setup for its planet and level", () => {
    const t = read(templateOf(extraction, templateMarket, index, DEFAULT_SETTINGS, 4, 1500));
    expect(t).toMatchObject({ Cmt: "Yutani · Extract Processed A · Lava · L4", CmdCtrLv: 4, Pln: PLANET_AB });
    expect(t.P.reduce((sum, p) => sum + p.H, 0)).toBe(extraction.fit.buildings.heads);
  });

  it("writes a factory for the planet type of the settings", () => {
    expect(read(templateOf(factory, templateMarket, index, { ...DEFAULT_SETTINGS, factoryPlanetTypeId: GAS }, 5, 1500)).Pln).toBe(GAS);
  });

  it("is null for an unknown product, and for a planet type whose buildings are unknown", () => {
    const without = new Map([...index].filter(([typeId]) => typeId !== PA));
    expect(templateOf(extraction, templateMarket, without, DEFAULT_SETTINGS, 5, 1500)).toBeNull();
    expect(templateOf(extraction, { ...templateMarket, buildings: {} }, index, DEFAULT_SETTINGS, 5, 1500)).toBeNull();
  });
});
