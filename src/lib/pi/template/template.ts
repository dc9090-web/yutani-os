// Writes a laid-out setup as the JSON text EVE's colony template import reads. Pure and client-safe.
import type { Fit, ProductIndex } from "../planner/fit.js";
import type { PiBuildingTypes } from "../types.js";
import { layoutFor } from "./layout.js";

/** km. EVE offers a template for any planet of its type, whatever the size, so one figure serves all. */
export const TEMPLATE_DIAMETER = 8160;

export interface TemplateInput {
  name: string;
  ccLevel: number;
  planetTypeId: number;
  productId: number;
  fit: Fit;
  index: ProductIndex;
  buildings: PiBuildingTypes;
  ratePerHeadHour: number;
}

const radians = (x: number): number => Number(x.toFixed(5));

/** EVE's template text, or null when the layout cannot be made or the planet type lacks a building the fit needs. */
export function templateFor(input: TemplateInput): string | null {
  const { name, ccLevel, planetTypeId, productId, fit, index, buildings, ratePerHeadHour } = input;
  const layout = layoutFor(fit, productId, index, ratePerHeadHour);
  if (!layout || layout.pins.some(({ role }) => buildings[role] === null)) return null;

  const text = JSON.stringify({
    CmdCtrLv: ccLevel,
    Cmt: name,
    Diam: TEMPLATE_DIAMETER,
    L: layout.links.map(({ a, b, level }) => ({ D: b, Lv: level, S: a })),
    P: layout.pins.map(({ role, typeId, heads, la, lo }) => ({
      H: heads, La: radians(la), Lo: radians(lo), S: typeId, T: buildings[role],
    })),
    Pln: planetTypeId,
    R: layout.routes.map(({ path, typeId, quantity }) => ({ P: path, Q: quantity, T: typeId })),
  });
  // EVE writes the diameter as a decimal, which JSON.stringify cannot. Quotes in the name are
  // escaped, so only the key itself matches.
  return text.replace(`"Diam":${TEMPLATE_DIAMETER}`, `"Diam":${TEMPLATE_DIAMETER.toFixed(1)}`);
}
