// The lines of a setup's and a chain's panel. Pure and client-safe.
import { grouped, isk } from "../../view/format.js";
import { piMoney, piMoneySum } from "../format.js";
import type { Line } from "../line.js";
import type { PiPlanetType, PiProduct } from "../types.js";
import type { ChainResult, ChainStage } from "./chains.js";
import type { Fit, ProductIndex } from "./fit.js";
import type { PlacedChain, PlanSlot } from "./plan.js";
import { HIGHTECH_PLANET_NAMES } from "./rules.js";
import type { PlannerSettings } from "./settings.js";
import { buyPrice, sellPrice, type SetupResult, type SetupSpec } from "./setups.js";
import { haulText, KIND_LABEL, nameOf, planetName, setupFrom, slotHaul } from "./words.js";

const counted = (n: number, one: string, many: string): string => `${grouped(n)} ${n === 1 ? one : many}`;
/** Units per day: whole, or one decimal for the few a day of an advanced product. */
const units = (n: number): string => grouped(n < 100 ? Number(n.toFixed(1)) : Math.round(n));

export function setupTitle(spec: SetupSpec, index: ProductIndex, planetTypes: PiPlanetType[]): string {
  return `${KIND_LABEL[spec.kind]}: ${nameOf(index, spec.productId)} (${setupFrom(spec, index, planetTypes)})`;
}

/** "22 Advanced Industry Facilities, 1 launchpad, 2 storage". */
function buildingWords({ buildings: b, headsByRaw }: Fit, index: ProductIndex): string {
  const words = [
    b.basic && counted(b.basic, "Basic Industry Facility", "Basic Industry Facilities"),
    b.advanced && counted(b.advanced, "Advanced Industry Facility", "Advanced Industry Facilities"),
    b.hightech && counted(b.hightech, "High-Tech Production Plant", "High-Tech Production Plants"),
    b.launchpads && counted(b.launchpads, "launchpad", "launchpads"),
    b.storage && `${b.storage} storage`,
  ];
  if (b.heads > 0) {
    const split = headsByRaw.length < 2 ? "" : ` (${headsByRaw.map((h) => `${h.heads} ${nameOf(index, h.typeId)}`).join(", ")})`;
    words.push(`${counted(b.heads, "head", "heads")} on ${counted(b.ecus, "extractor unit", "extractor units")}${split}`);
  }
  return words.filter(Boolean).join(", ");
}

/** "Revenue 29.04M − inputs 19.01M − … = 4.93M per day", from the figures the profit was made of. `after`
 *  goes on from there. */
function arithmetic(revenue: number, less: [label: string, value: number][], after = ""): Line {
  const sum = piMoneySum(revenue, less.map(([, value]) => value));
  const parts = less.map(([label], i) => ` − ${label} ${sum.deductions[i]}`);
  return [{ mono: `Revenue ${sum.start}${parts.join("")} = ${sum.total} per day${after}` }];
}

/** "2,640 Refined AB at 11,000.00 ISK": units per day and the price of one. */
function priced(typeId: number, perDay: number, index: ProductIndex, price: (product: PiProduct) => number | null): Line {
  const product = index.get(typeId);
  const each = product ? price(product) : null;
  return [{ mono: units(perDay) }, ` ${nameOf(index, typeId)}`, ...(each === null ? [] : [" at ", { mono: isk(each) }])];
}

/** What a planet earns as one stage of a chain: the chain's own arithmetic, and an even share of it. */
function chainShare(chain: PlacedChain, productId: number, index: ProductIndex): Line[] {
  const { revenue, customs, fees, profit, planets } = chain;
  const name = nameOf(index, productId);
  return [
    [`One stage of the ${name} chain. The revenue is for ${name} and any surplus the extraction planets sell.`],
    arithmetic(revenue, [["customs", customs], ["fees", fees]], ` ÷ ${planets} planets = ${piMoney(profit / planets)} for this planet`),
  ];
}

/** The panel's lines in order, without the assumptions sentence. As one stage of a chain, `setup`
 *  describes the planet running alone in full, so of its figures only the buildings hold. */
export function setupLines(setup: SetupResult, index: ProductIndex, selling: PlannerSettings["selling"], slot?: PlanSlot): Line[] {
  const { spec, fit, inputsPerDay } = setup;
  const factory = spec.kind === "factory";
  const chain = slot?.chain ?? null;
  const less: [string, number][] = [
    ...(factory ? [["inputs", setup.inputCost], ["import tax", setup.importTax]] as [string, number][] : []),
    ["export tax", setup.exportTax],
    ["fees", setup.fees],
  ];

  const lines: Line[] = [[`${buildingWords(fit, index)} · setup `, { mono: `${piMoney(fit.cost)} ISK` }]];
  if (spec.needsHightechPlanet) lines.push([`Needs a ${HIGHTECH_PLANET_NAMES.join(" or ")} planet.`]);
  if (factory && !chain) {
    lines.push(["In per day: ", ...inputsPerDay.flatMap((i, n) => [
      ...(n === 0 ? [] : [", "]),
      ...priced(i.typeId, i.units, index, (p) => buyPrice(p, { selling })),
    ])]);
  }
  if (chain) lines.push(...chainShare(chain, slot!.chainProductId!, index));
  else {
    lines.push(["Out per day: ", ...priced(spec.productId, setup.outputPerDay, index, (p) => sellPrice(p, { selling }))]);
    lines.push(arithmetic(setup.revenue, less));
  }
  lines.push(["Hauling per reset: ", { mono: haulText(slot ? slotHaul(slot) : setup) }]);
  if (factory && !chain) lines.push(["Working capital: ", { mono: `${piMoney(setup.workingCapital)} ISK` }, " for one reset's inputs"]);
  return lines;
}

function stageLine({ productId, via, planetTypeId, planets, unitsPerDay }: ChainStage, index: ProductIndex, planetTypes: PiPlanetType[]): Line {
  const count = planets < 0.05 ? "<0.1" : planets.toFixed(1);
  const name = nameOf(index, productId);
  return [
    { mono: count },
    via === "extract" ? ` planets extracting ${name} on ${planetName(planetTypes, planetTypeId)}` : ` planets making ${name} in a high-sec factory`,
    " · ", { mono: units(unitsPerDay) }, " per day",
  ];
}

export function chainLines(
  chain: ChainResult, index: ProductIndex, planetTypes: PiPlanetType[], selling: PlannerSettings["selling"],
): { stages: Line[]; lines: Line[] } {
  return {
    stages: chain.stages.map((stage) => stageLine(stage, index, planetTypes)),
    lines: [
      ["Out per day: ", ...priced(chain.productId, chain.unitsPerDay, index, (p) => sellPrice(p, { selling }))],
      arithmetic(chain.revenue, [["customs", chain.customs], ["fees", chain.fees]]),
      [
        { mono: piMoney(chain.profit) }, " over ", { mono: chain.planets.toFixed(1) }, " planets",
        " = ", { mono: piMoney(chain.profitPerPlanet) }, " per planet per day",
      ],
    ],
  };
}
