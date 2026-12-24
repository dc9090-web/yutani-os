"use client";
import type { ReactNode } from "react";
import type { ColonyFlow } from "../../lib/pi/colonies/flow.js";
import { extractedBy, programOf, programTotal } from "../../lib/pi/colonies/program.js";
import type { PriceIndex } from "../../lib/pi/colonies/value.js";
import type { Colony, ColonyExtractor } from "../../lib/pi/colonies/types.js";
import {
  exportLines, extractorFacts, factoryLines, importFacts, stockLines, unpricedText, whenText,
} from "../../lib/pi/colonies/words.js";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import { relativeTime, stamp } from "../../lib/view/format.js";
import { PanelShell } from "./PanelShell.js";

const DASH = "—";

/** One heading and its lines; `empty` stands in when there are none. */
function Lines({ title, empty, children }: { title: string; empty?: string; children: ReactNode[] }) {
  if (children.length === 0 && empty === undefined) return null;
  return (
    <div>
      <h3 className="yo-label">{title}</h3>
      {children.length === 0 ? <p>{empty}</p> : <ul className="pi-stages">{children}</ul>}
    </div>
  );
}

/** "Aqueous Liquids · 10 heads · 12k an hour · 789k in all · 43% extracted so far · ends 2026-12-25 10:00 UTC". */
function extractorText(extractor: ColonyExtractor, index: ProductIndex, now: number): string {
  const facts = extractorFacts(extractor, index);
  const p = programOf(extractor);
  if (p === null) return facts;
  const total = programTotal(p);
  // Rounded down, so a running program never reads as finished. One too short for a cycle pays out nothing.
  const share = total === 0 ? DASH : `${Math.floor((extractedBy(p, now) / total) * 100)}%`;
  return [facts, `${share} extracted so far`, `${p.expiryMs <= now ? "ended" : "ends"} ${stamp(new Date(p.expiryMs))} UTC`].join(" · ");
}

/** One colony's extractors, factories and goods. */
export function ColonyPanel({ colony, flow, unpriced, prices, index, now, onClose }: {
  colony: Colony;
  flow: ColonyFlow;
  /** The goods its value leaves out. */
  unpriced: number[];
  prices: PriceIndex;
  index: ProductIndex;
  now: number;
  onClose: () => void;
}) {
  const { characterId, characterName, planetId, planetName, extractors, lastUpdate } = colony;
  const noPrice = unpricedText(unpriced, index);

  return (
    <PanelShell title={`${characterName}: ${planetName}`} subject={`${characterId}:${planetId}`} onClose={onClose}>
      <div className="pi-facts pi-colony">
        <Lines title="Extractors">
          {extractors.map((e, i) => <li key={i}>{extractorText(e, index, now)}</li>)}
        </Lines>
        <Lines title="Factories">
          {factoryLines(flow, index).map((line, i) => <li key={i}>{line}</li>)}
        </Lines>
        <Lines title="Imports">
          {flow.imports.map((line) => (
            <li key={line.typeId}>{`${importFacts(line, index)} · ${whenText("ran out", "runs out", line.runsOutMs, now)}`}</li>
          ))}
        </Lines>
        <Lines title="Exports" empty="Nothing right now">
          {exportLines(flow, prices, index).map((line, i) => <li key={i}>{line}</li>)}
        </Lines>
        <Lines title={`Stock as of ${relativeTime(new Date(lastUpdate), new Date(now))}`} empty="Nothing in stock">
          {stockLines(colony, index).map((line, i) => <li key={i}>{line}</li>)}
        </Lines>
      </div>
      <div className="pi-foot">
        <div>
          <p>Value is before customs tax and fees</p>
          {noPrice === null ? null : <p>{noPrice}</p>}
        </div>
      </div>
    </PanelShell>
  );
}
