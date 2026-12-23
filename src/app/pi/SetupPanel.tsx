"use client";
import { piMoney, piMoneySum } from "../../lib/pi/format.js";
import type { ChainResult, ChainStage } from "../../lib/pi/planner/chains.js";
import type { Fit, ProductIndex } from "../../lib/pi/planner/fit.js";
import type { PlacedChain, PlanSlot } from "../../lib/pi/planner/plan.js";
import { HIGHTECH_PLANET_NAMES } from "../../lib/pi/planner/rules.js";
import type { PlannerSettings } from "../../lib/pi/planner/settings.js";
import { buyPrice, sellPrice, type SetupResult } from "../../lib/pi/planner/setups.js";
import type { PiPlanetType, PiProduct } from "../../lib/pi/types.js";
import { grouped, isk } from "../../lib/view/format.js";
import { PanelShell } from "./PanelShell.js";
import { haulText, KIND_LABEL, nameOf, planetName, setupFrom, slotHaul } from "./words.js";

const counted = (n: number, one: string, many: string): string => `${grouped(n)} ${n === 1 ? one : many}`;
/** Units per day: whole, or one decimal for the few a day of an advanced product. */
const units = (n: number): string => grouped(n < 100 ? Number(n.toFixed(1)) : Math.round(n));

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
function Arithmetic({ revenue, less, after = "" }: { revenue: number; less: [label: string, value: number][]; after?: string }) {
  const sum = piMoneySum(revenue, less.map(([, value]) => value));
  const parts = less.map(([label], i) => ` − ${label} ${sum.deductions[i]}`);
  return <p className="yo-mono">{`Revenue ${sum.start}${parts.join("")} = ${sum.total} per day${after}`}</p>;
}

/** "2,640 Refined AB at 11,000.00 ISK": units per day and the price of one. */
function Priced({ typeId, perDay, index, price }: {
  typeId: number;
  perDay: number;
  index: ProductIndex;
  price: (product: PiProduct) => number | null;
}) {
  const product = index.get(typeId);
  const each = product ? price(product) : null;
  return (
    <>
      <span className="yo-mono">{units(perDay)}</span> {nameOf(index, typeId)}
      {each === null ? null : <> at <span className="yo-mono">{isk(each)}</span></>}
    </>
  );
}

/** What a planet earns as one stage of a chain: the chain's own arithmetic, and an even share of it. */
function ChainShare({ chain, productId, index }: { chain: PlacedChain; productId: number; index: ProductIndex }) {
  const { revenue, customs, fees, profit, planets } = chain;
  const name = nameOf(index, productId);
  return (
    <>
      <p>One stage of the {name} chain. The revenue is for {name} and any surplus the extraction planets sell.</p>
      <Arithmetic
        revenue={revenue} less={[["customs", customs], ["fees", fees]]}
        after={` ÷ ${planets} planets = ${piMoney(profit / planets)} for this planet`}
      />
    </>
  );
}

/** One planet's buildings, goods and money. */
export function SetupPanel({ setup, index, planetTypes, selling, assumes, slot, onClose }: {
  setup: SetupResult;
  index: ProductIndex;
  planetTypes: PiPlanetType[];
  /** Which side of the book the prices come from. */
  selling: PlannerSettings["selling"];
  /** The assumptions in words; empty for none. */
  assumes: string;
  /** The slot of the plan it is for. As one stage of a chain, `setup` describes the planet running alone
   *  in full, so of its figures only the buildings hold. */
  slot?: PlanSlot;
  onClose: () => void;
}) {
  const { spec, fit, inputsPerDay } = setup;
  const name = nameOf(index, spec.productId);
  const factory = spec.kind === "factory";
  const chain = slot?.chain ?? null;
  const less: [string, number][] = [
    ...(factory ? [["inputs", setup.inputCost], ["import tax", setup.importTax]] as [string, number][] : []),
    ["export tax", setup.exportTax],
    ["fees", setup.fees],
  ];

  return (
    <PanelShell title={`${KIND_LABEL[spec.kind]}: ${name} (${setupFrom(spec, index, planetTypes)})`} subject={spec.id} onClose={onClose}>
      <div className="pi-facts">
        <p>{buildingWords(fit, index)} · setup <span className="yo-mono">{piMoney(fit.cost)} ISK</span></p>
        {spec.needsHightechPlanet ? <p>Needs a {HIGHTECH_PLANET_NAMES.join(" or ")} planet.</p> : null}
        {factory && !chain ? (
          <p>In per day: {inputsPerDay.map((i, n) => (
            <span key={i.typeId}>{n === 0 ? "" : ", "}<Priced typeId={i.typeId} perDay={i.units} index={index} price={(p) => buyPrice(p, { selling })} /></span>
          ))}</p>
        ) : null}
        {chain ? <ChainShare chain={chain} productId={slot!.chainProductId!} index={index} /> : (
          <>
            <p>Out per day: <Priced typeId={spec.productId} perDay={setup.outputPerDay} index={index} price={(p) => sellPrice(p, { selling })} /></p>
            <Arithmetic revenue={setup.revenue} less={less} />
          </>
        )}
        <p>Hauling per reset: <span className="yo-mono">{haulText(slot ? slotHaul(slot) : setup)}</span></p>
        {factory && !chain ? <p>Working capital: <span className="yo-mono">{piMoney(setup.workingCapital)} ISK</span> for one reset&apos;s inputs</p> : null}
        {assumes === "" ? null : <p className="yo-muted">{assumes}</p>}
      </div>
    </PanelShell>
  );
}

function stageWords({ productId, via, planetTypeId, planets, unitsPerDay }: ChainStage, index: ProductIndex, planetTypes: PiPlanetType[]) {
  const count = planets < 0.05 ? "<0.1" : planets.toFixed(1);
  const name = nameOf(index, productId);
  return (
    <>
      <span className="yo-mono">{count}</span>
      {via === "extract" ? ` planets extracting ${name} on ${planetName(planetTypes, planetTypeId)}` : ` planets making ${name} in a high-sec factory`}
      {" · "}<span className="yo-mono">{units(unitsPerDay)}</span> per day
    </>
  );
}

/** A self-supplied product: the planets of every stage, and the money of the whole chain. */
export function ChainPanel({ chain, index, planetTypes, selling, assumes, onClose }: {
  chain: ChainResult;
  index: ProductIndex;
  planetTypes: PiPlanetType[];
  selling: PlannerSettings["selling"];
  assumes: string;
  onClose: () => void;
}) {
  return (
    <PanelShell title={`Make it all yourself: ${nameOf(index, chain.productId)}`} subject={`chain:${chain.productId}`} onClose={onClose}>
      <div className="pi-facts">
        <ul className="pi-stages">
          {chain.stages.map((stage) => <li key={stage.productId}>{stageWords(stage, index, planetTypes)}</li>)}
        </ul>
        <p>Out per day: <Priced typeId={chain.productId} perDay={chain.unitsPerDay} index={index} price={(p) => sellPrice(p, { selling })} /></p>
        <Arithmetic revenue={chain.revenue} less={[["customs", chain.customs], ["fees", chain.fees]]} />
        <p>
          <span className="yo-mono">{piMoney(chain.profit)}</span> over <span className="yo-mono">{chain.planets.toFixed(1)}</span> planets
          {" = "}<span className="yo-mono">{piMoney(chain.profitPerPlanet)}</span> per planet per day
        </p>
        {assumes === "" ? null : <p className="yo-muted">{assumes}</p>}
      </div>
    </PanelShell>
  );
}
