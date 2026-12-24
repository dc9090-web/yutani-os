// Which planet a setup's colony template is for, what it is called, and its text. Pure.
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import { BARREN } from "../../lib/pi/planner/rules.js";
import type { PlannerSettings } from "../../lib/pi/planner/settings.js";
import type { SetupResult, SetupSpec } from "../../lib/pi/planner/setups.js";
import { templateFor } from "../../lib/pi/template/template.js";
import type { PiMarketData, PiPlanetType } from "../../lib/pi/types.js";
import { KIND_LABEL, nameOf, planetName } from "../../lib/pi/planner/words.js";

export { BARREN };

/** The planet type a setup's template is for: its own for extraction; for a factory the chosen one, or
 *  Barren when it needs high-tech plants the chosen type lacks. */
export function templatePlanet(spec: SetupSpec, chosen: number, buildings: PiMarketData["buildings"]): number {
  if (spec.planetTypeId !== null) return spec.planetTypeId;
  return spec.needsHightechPlanet && buildings[chosen]?.hightech == null ? BARREN : chosen;
}

/** "Yutani · Extract Coolant · Gas · L5" */
export function templateName(spec: SetupSpec, index: ProductIndex, planetTypes: PiPlanetType[], planetTypeId: number, ccLevel: number): string {
  return `Yutani · ${KIND_LABEL[spec.kind]} ${nameOf(index, spec.productId)} · ${planetName(planetTypes, planetTypeId)} · L${ccLevel}`;
}

/** The template text for a result at a command center level, or null when it cannot be made. */
export function templateOf(
  { spec, fit }: SetupResult, market: PiMarketData, index: ProductIndex, settings: PlannerSettings, ccLevel: number, ratePerHeadHour: number,
): string | null {
  const planetTypeId = templatePlanet(spec, settings.factoryPlanetTypeId, market.buildings);
  const buildings = market.buildings[planetTypeId];
  if (buildings === undefined || !index.has(spec.productId)) return null;
  return templateFor({
    name: templateName(spec, index, market.planetTypes, planetTypeId, ccLevel),
    ccLevel, planetTypeId, productId: spec.productId, fit, index, buildings, ratePerHeadHour,
  });
}
