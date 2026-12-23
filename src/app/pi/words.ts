// How the Planner tab words a setup. Pure: the tables and the panel share it.
import { PI_TIER_LABELS } from "../../lib/pi/groups.js";
import { piPercent } from "../../lib/pi/format.js";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import type { PlanSlot, PlanWarning } from "../../lib/pi/planner/plan.js";
import type { PlannerSettings } from "../../lib/pi/planner/settings.js";
import type { SetupKind, SetupSpec } from "../../lib/pi/planner/setups.js";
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

/** m³ per reset, of a setup, a slot of the plan or, without a `spec`, the whole plan. */
interface Haul { spec?: SetupSpec; haulInM3: number; haulOutM3: number }

/** "24,077 m³ in · 5,940 m³ out"; an extraction planet only hauls out. Breaks only after the dot. */
export function haulText({ spec, haulInM3, haulOutM3 }: Haul): string {
  const out = `${grouped(Math.round(haulOutM3))}\u00a0m³\u00a0out`;
  return spec?.kind === "extract" ? out : `${grouped(Math.round(haulInM3))}\u00a0m³\u00a0in\u00a0· ${out}`;
}

/** What a slot really hauls: a chain's planet may ship less than its setup could. */
export function slotHaul({ result, haulInM3, haulOutM3 }: PlanSlot): Haul {
  return { spec: result.spec, haulInM3: haulInM3 ?? result.haulInM3, haulOutM3: haulOutM3 ?? result.haulOutM3 };
}

/** One sentence for each thing the plan has to say about itself. */
export function planWarningText(w: PlanWarning, index: ProductIndex, { shareCap }: PlannerSettings): string {
  const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
  const areEmpty = (n: number) => `${count(n, "slot")} ${n === 1 ? "is" : "are"} empty`;
  const rest = (n: number) => `${count(n, "planet")} ${n === 1 ? "rests" : "rest"}`;
  switch (w.kind) {
    case "shareCap":
      return `${nameOf(index, w.productId)}: the plan stops ${w.side === "bought" ? "buying " : ""}at ${piPercent(shareCap)} of what is on the market per reset.`;
    case "noBook":
      return `${nameOf(index, w.productId)}: the order book has none on the side the plan trades with, so the plan leaves it out.`;
    case "missingPrice":
      return `${w.count === 1 ? "1 setup or chain" : `${w.count} setups or chains`} left out: a price is missing.`;
    case "extractionFull":
      return `Extraction ran out of planets while ${count(w.unusedSlots, "slot")} ${w.unusedSlots === 1 ? "was" : "were"} still free. Add a system under Where.`;
    case "chainTooBig":
      return `${nameOf(index, w.productId)}: a full chain needs ${count(w.planets, "planet")}, more than this plan can give it. Buying inputs in Jita, or choosing more systems, changes that.`;
    case "noSystem":
      return "No low-sec system chosen: extraction has nowhere to go.";
    case "emptySlots":
      return w.reason === "nothingProfits"
        ? `${areEmpty(w.count)}: nothing else makes a profit.`
        : `${areEmpty(w.count)}: the market share cap, or an empty order book, keeps out what else would make a profit.`;
    case "sellsAndBuys":
      return `${nameOf(index, w.productId)}: the plan both sells and buys it. It does not move goods between your own planets.`;
    case "assumedRate":
      return `${rest(w.slots)} on the assumed extraction rate.`;
    case "assumedTax":
      return `${rest(w.slots)} on an assumed customs tax.`;
    default: {
      const unhandled: never = w;
      return unhandled;
    }
  }
}
