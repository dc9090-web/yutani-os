// How the Planner tab words a setup. Pure: the tables and the panel share it.
import { PI_TIER_LABELS } from "../../lib/pi/groups.js";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import type { SetupKind, SetupResult, SetupSpec } from "../../lib/pi/planner/setups.js";
import type { PiPlanetType } from "../../lib/pi/types.js";
import { grouped } from "../../lib/view/format.js";

export const KIND_LABEL: Readonly<Record<SetupKind, string>> = { extract: "Extract", factory: "Factory" };

export function nameOf(index: ProductIndex, typeId: number): string {
  return index.get(typeId)?.name ?? `Type ${typeId}`;
}

export function planetName(planetTypes: PiPlanetType[], typeId: number | null): string {
  return planetTypes.find((p) => p.typeId === typeId)?.name ?? `Type ${typeId}`;
}

const NUMERALS = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];

/** "Tama XIV". Planets number well past the five skill levels `roman` in view/format knows. */
export function planetLabel(system: string, index: number): string {
  return `${system} ${"X".repeat(Math.floor(index / 10))}${NUMERALS[index % 10]}`;
}

/** Where the product comes from: the planet type, or a factory's tiers ("processed → refined"). */
export function setupFrom(spec: SetupSpec, index: ProductIndex, planetTypes: PiPlanetType[]): string {
  if (spec.kind === "extract") return planetName(planetTypes, spec.planetTypeId);
  const tier = index.get(spec.productId)?.tier ?? 0;
  return PI_TIER_LABELS.slice(tier - (spec.depth ?? 1), tier + 1).join(" → ").toLowerCase();
}

/** "24,077 m³ in · 5,940 m³ out"; an extraction planet only hauls out. Breaks only after the dot. */
export function haulText({ spec, haulInM3, haulOutM3 }: SetupResult): string {
  const out = `${grouped(Math.round(haulOutM3))}\u00a0m³\u00a0out`;
  return spec.kind === "extract" ? out : `${grouped(Math.round(haulInM3))}\u00a0m³\u00a0in\u00a0· ${out}`;
}
