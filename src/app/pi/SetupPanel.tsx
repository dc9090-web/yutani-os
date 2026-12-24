"use client";
import type { Line } from "../../lib/pi/line.js";
import type { ChainResult } from "../../lib/pi/planner/chains.js";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import type { PlanSlot } from "../../lib/pi/planner/plan.js";
import type { PlannerSettings } from "../../lib/pi/planner/settings.js";
import { chainLines, setupLines, setupTitle } from "../../lib/pi/planner/setup-lines.js";
import type { SetupResult } from "../../lib/pi/planner/setups.js";
import { nameOf } from "../../lib/pi/planner/words.js";
import type { PiPlanetType } from "../../lib/pi/types.js";
import { LineText } from "./LineText.js";
import { PanelShell } from "./PanelShell.js";

/** A line as a paragraph; one that is a figure from end to end is set in the mono face as a whole, and the
 *  goods of a list stand in a span each. */
function Paragraph({ line }: { line: Line }) {
  const [first, ...rest] = line;
  if (rest.length === 0 && typeof first === "object") return <p className="yo-mono">{first.mono}</p>;
  if (!rest.includes(", ")) return <p><LineText line={line} /></p>;
  const items: Line[] = [[]];
  for (const part of rest) {
    if (part === ", ") items.push([]);
    items.at(-1)!.push(part);
  }
  return <p><LineText line={[first!]} />{items.map((item, i) => <span key={i}><LineText line={item} /></span>)}</p>;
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
  /** The slot of the plan it is for. */
  slot?: PlanSlot;
  onClose: () => void;
}) {
  return (
    <PanelShell title={setupTitle(setup.spec, index, planetTypes)} subject={setup.spec.id} onClose={onClose}>
      <div className="pi-facts">
        {setupLines(setup, index, selling, slot).map((line, i) => <Paragraph key={i} line={line} />)}
        {assumes === "" ? null : <p className="yo-muted">{assumes}</p>}
      </div>
    </PanelShell>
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
  const { stages, lines } = chainLines(chain, index, planetTypes, selling);
  return (
    <PanelShell title={`Make it all yourself: ${nameOf(index, chain.productId)}`} subject={`chain:${chain.productId}`} onClose={onClose}>
      <div className="pi-facts">
        <ul className="pi-stages">
          {stages.map((line, i) => <li key={chain.stages[i]!.productId}><LineText line={line} /></li>)}
        </ul>
        {lines.map((line, i) => <Paragraph key={i} line={line} />)}
        {assumes === "" ? null : <p className="yo-muted">{assumes}</p>}
      </div>
    </PanelShell>
  );
}
