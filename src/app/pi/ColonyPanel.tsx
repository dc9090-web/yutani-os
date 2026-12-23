"use client";
import type { ReactNode } from "react";
import type { ColonyFlow } from "../../lib/pi/colonies/flow.js";
import { extractedBy, programOf, programRate, programTotal } from "../../lib/pi/colonies/program.js";
import type { PriceIndex } from "../../lib/pi/colonies/value.js";
import type { Colony, ColonyExtractor } from "../../lib/pi/colonies/types.js";
import { piMoney, piUnits } from "../../lib/pi/format.js";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import { relativeTime, stamp } from "../../lib/view/format.js";
import { whenText } from "./colony-words.js";
import { PanelShell } from "./PanelShell.js";
import { nameOf } from "./words.js";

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
  const p = programOf(extractor);
  if (p === null) return "No program";
  const total = programTotal(p);
  // Rounded down, so a running program never reads as finished. One too short for a cycle pays out nothing.
  const share = total === 0 ? DASH : `${Math.floor((extractedBy(p, now) / total) * 100)}%`;
  return [
    nameOf(index, p.productTypeId),
    `${p.heads} head${p.heads === 1 ? "" : "s"}`,
    `${piUnits(programRate(p))} an hour`,
    `${piUnits(total)} in all`,
    `${share} extracted so far`,
    `${p.expiryMs <= now ? "ended" : "ends"} ${stamp(new Date(p.expiryMs))} UTC`,
  ].join(" · ");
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
  const { characterId, characterName, planetId, planetName, extractors, stock, lastUpdate } = colony;
  const exportValue = (typeId: number, perDay: number): string => {
    const buy = prices.get(typeId)?.buy ?? null;
    return buy === null ? DASH : `${piMoney(perDay * buy)} ISK`;
  };

  return (
    <PanelShell title={`${characterName}: ${planetName}`} subject={`${characterId}:${planetId}`} onClose={onClose}>
      <div className="pi-facts pi-colony">
        <Lines title="Extractors">
          {extractors.map((e, i) => <li key={i}>{extractorText(e, index, now)}</li>)}
        </Lines>
        <Lines title="Factories">
          {[
            ...flow.factories.map(({ outputTypeId, count, share }) => (
              <li key={outputTypeId}>{`${count} × ${nameOf(index, outputTypeId)} · ${Math.round(share * 100)}% of full rate`}</li>
            )),
            ...(flow.unknownFactories === 0 ? [] : [<li key="unknown">{`${flow.unknownFactories} with an unknown recipe`}</li>]),
          ]}
        </Lines>
        <Lines title="Imports">
          {flow.imports.map(({ typeId, perDay, stock: held, runsOutMs }) => (
            <li key={typeId}>
              {`${nameOf(index, typeId)} · ${piUnits(perDay)} a day · ${piUnits(held)} in stock · ${whenText("ran out", "runs out", runsOutMs, now)}`}
            </li>
          ))}
        </Lines>
        <Lines title="Exports" empty="Nothing right now">
          {flow.exports.map(({ typeId, perDay }) => (
            <li key={typeId}>{`${nameOf(index, typeId)} · ${piUnits(perDay)} a day · ${exportValue(typeId, perDay)} at Jita buy`}</li>
          ))}
        </Lines>
        <Lines title={`Stock as of ${relativeTime(new Date(lastUpdate), new Date(now))}`} empty="Nothing in stock">
          {stock.map(({ typeId, amount }) => <li key={typeId}>{`${nameOf(index, typeId)} · ${piUnits(amount)}`}</li>)}
        </Lines>
      </div>
      <div className="pi-foot">
        <div>
          <p>Value is before customs tax and fees</p>
          {unpriced.length === 0 ? null : <p>{`No price for ${unpriced.map((id) => nameOf(index, id)).join(", ")}`}</p>}
        </div>
      </div>
    </PanelShell>
  );
}
