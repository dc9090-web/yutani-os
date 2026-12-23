// How the Planner tab words a setup. Pure: the tables and the panel share it.
import { PI_TIER_LABELS } from "../../lib/pi/groups.js";
import { piPercent } from "../../lib/pi/format.js";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import type { PlanSlot, PlanWarning } from "../../lib/pi/planner/plan.js";
import type { PlannerSettings } from "../../lib/pi/planner/settings.js";
import type { SetupKind, SetupSpec } from "../../lib/pi/planner/setups.js";
import type { PiPlanetType, PiSystem } from "../../lib/pi/types.js";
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
  return { spec: result.spec, haulInM3, haulOutM3 };
}

/** What limits the plan, then what it assumes, then what the market does to it. */
const WARNING_ORDER: Readonly<Record<PlanWarning["kind"], number>> = {
  noSystem: 0, extractionFull: 1, chainTooBig: 2, emptySlots: 3,
  assumedRate: 4, assumedTax: 5,
  shareCap: 6, noBook: 7, sellsAndBuys: 8, missingPrice: 9,
};

/** One warning in words. With `names`, the sentence is about those products and ends in their list. */
export interface WarningLine { sentence: string; names: string[] }

/** The warnings as the page lists them: in order of weight, and those that only differ in their product
 *  as one. `systems`: those in use. */
export function planWarningLines(
  warnings: PlanWarning[], index: ProductIndex, { shareCap, inputs }: PlannerSettings, systems: PiSystem[],
): WarningLine[] {
  const own = inputs === "own";
  const noPlanetLeft = warnings.some((w) => w.kind === "extractionFull") || (own && systems.every((s) => s.planets.length === 0));
  // With nothing bought a factory cannot run without extraction, so the planets are the whole reason.
  const whyEmpty = !noPlanetLeft ? "nothing else makes a profit"
    : `extraction has no planet left${own ? "" : ", and no factory makes a profit"}`;
  const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
  const areEmpty = (n: number) => `${count(n, "slot")} ${n === 1 ? "is" : "are"} empty`;
  const rest = (n: number) => `${count(n, "planet")} ${n === 1 ? "rests" : "rest"}`;

  const sentenceOf = (w: PlanWarning): string => {
    switch (w.kind) {
      case "shareCap":
        return `The plan stops ${w.side === "bought" ? "buying" : "selling"} at ${piPercent(shareCap)} of what is on the market per reset`;
      case "noBook":
        return "The market has nothing on the side of the order book the plan needs, so the plan cannot trade there";
      case "sellsAndBuys":
        return "The plan both sells and buys, because it does not move goods between your own planets";
      case "missingPrice":
        return `${w.count === 1 ? "1 setup or chain" : `${w.count} setups or chains`} left out: a price is missing.`;
      case "extractionFull":
        return `Extraction ran out of planets while ${count(w.unusedSlots, "slot")} ${w.unusedSlots === 1 ? "was" : "were"} still free. Add a system under Where.`;
      case "chainTooBig":
        return `${nameOf(index, w.productId)}: a full chain needs ${count(w.planets, "planet")}, more than this plan can give it. Buying inputs in Jita, or choosing more systems, changes that. The count is at the assumed extraction rate.`;
      case "noSystem":
        return "No low-sec system chosen: extraction has nowhere to go.";
      case "emptySlots":
        if (w.reason === "capReached") return `${areEmpty(w.count)}: the market share cap, or an empty order book, keeps out what else would make a profit.`;
        return `${areEmpty(w.count)}: ${whyEmpty}.`;
      case "assumedRate":
        return `${rest(w.slots)} on the assumed extraction rate.`;
      case "assumedTax":
        return `${rest(w.slots)} on an assumed customs tax.`;
      default: {
        const unhandled: never = w;
        return unhandled;
      }
    }
  };

  const lines = new Map<string, WarningLine>();
  for (const w of [...warnings].sort((a, b) => WARNING_ORDER[a.kind] - WARNING_ORDER[b.kind])) {
    const sentence = sentenceOf(w);
    const line = lines.get(sentence) ?? { sentence, names: [] };
    if (w.kind === "shareCap" || w.kind === "noBook" || w.kind === "sellsAndBuys") line.names.push(nameOf(index, w.productId));
    lines.set(sentence, line);
  }
  return [...lines.values()];
}
