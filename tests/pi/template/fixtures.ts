// Fits written out by hand, so that the layout is tested against known counts.
import { buildingCount, indexProducts, type Buildings, type Fit } from "../../../src/lib/pi/planner/fit.js";
import type { PiBuildingTypes } from "../../../src/lib/pi/types.js";
import { PA, PB, PRODUCTS, RA, RB, SP2, XAB, XAC } from "../planner/fixtures.js";

export const index = indexProducts(PRODUCTS);
export const RATE = 1500;

/** A fit with these buildings; the figures a template does not use are zero. */
export function fitWith(
  buildings: Partial<Buildings>,
  facilities: Fit["facilities"],
  headsByRaw: Fit["headsByRaw"] = [],
): Fit {
  return {
    buildings: { ecus: 0, heads: 0, basic: 0, advanced: 0, hightech: 0, launchpads: 0, storage: 0, ...buildings },
    facilities, headsByRaw,
    power: 0, cpu: 0, outputPerHour: 0, inputsPerHour: [], cost: 0,
  };
}

/** One raw to its processed good, 24 heads on three control units. */
export const toProcessed = fitWith(
  { ecus: 3, heads: 24, basic: 5, launchpads: 1 },
  [{ typeId: PA, kind: "basic", count: 5 }],
  [{ typeId: RA, heads: 24 }]);

/** Two raws to a refined good. */
export const toRefined = fitWith(
  { ecus: 2, heads: 14, basic: 4, advanced: 2, launchpads: 1, storage: 1 },
  [{ typeId: XAB, kind: "advanced", count: 2 }, { typeId: PA, kind: "basic", count: 2 }, { typeId: PB, kind: "basic", count: 2 }],
  [{ typeId: RA, heads: 7 }, { typeId: RB, heads: 7 }]);

/** Sixteen refined factories round two launchpads and a storage facility. */
export const factory = fitWith(
  { advanced: 16, launchpads: 2, storage: 1 },
  [{ typeId: XAB, kind: "advanced", count: 16 }]);

/** A specialized product with the refined inputs made beside it. */
export const deepFactory = fitWith(
  { advanced: 20, launchpads: 1, storage: 2 },
  [{ typeId: SP2, kind: "advanced", count: 4 }, { typeId: XAB, kind: "advanced", count: 8 }, { typeId: XAC, kind: "advanced", count: 8 }]);

export const pinCount = (fit: Fit): number => buildingCount(fit.buildings);

export const BARREN: PiBuildingTypes = { ecu: 2848, basic: 2473, advanced: 2474, hightech: 2475, storage: 2541, launchpad: 2544 };
