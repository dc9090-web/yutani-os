"use client";
import type { ReactNode, Ref } from "react";
import type { ColoniesTotal } from "../../lib/pi/colonies/total.js";
import { piMoney } from "../../lib/pi/format.js";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import type { Plan, PlanSlot, PlanWarning } from "../../lib/pi/planner/plan.js";
import type { PlannerSettings } from "../../lib/pi/planner/settings.js";
import { slotsWithKeys } from "../../lib/pi/planner/view.js";
import {
  coloniesText, haulText, isAssumed, KIND_LABEL, nameOf, placeOf, planNotes, planTotals, planWarningLines, slotHaul, warningText,
} from "../../lib/pi/planner/words.js";
import type { PiMarketData, PiSystem } from "../../lib/pi/types.js";
import { TemplateCell } from "./CopyTemplate.js";
import { Mark, ProductCell, RankingRow, RateMark } from "./Ranking.js";

function Figure({ label, children }: { label: string; children: ReactNode }) {
  return <div className="pi-figure"><dt className="yo-label">{label}</dt><dd className="yo-mono">{children}</dd></div>;
}

/** What the whole plan comes to. */
function Totals({ plan }: { plan: Plan }) {
  const notes = planNotes(plan);
  return (
    <>
      <dl className="pi-figures">
        {planTotals(plan).map(({ label, value, marked }) => (
          // Working capital rests on no assumption, so it has no place for the asterisk.
          <Figure key={label} label={label}>{value}{label === "Working capital" ? null : <Mark on={marked} />}</Figure>
        ))}
      </dl>
      {notes.length === 0 ? null : <div className="pi-foot"><div>{notes.map((note) => <p key={note}>{note}</p>)}</div></div>}
    </>
  );
}

/** Product names a warning lists before it folds the rest away. */
const NAMES_SHOWN = 8;

/** What the plan has to say about itself. */
export function Warnings({ warnings, index, settings, systems }: {
  warnings: PlanWarning[];
  index: ProductIndex;
  settings: PlannerSettings;
  /** Those in use. */
  systems: PiSystem[];
}) {
  if (warnings.length === 0) return null;
  return (
    <ul className="pi-warnings" aria-label="Warnings">
      {planWarningLines(warnings, index, settings, systems).map((line) => {
        const { sentence, names } = line;
        const more = names.length - NAMES_SHOWN;
        if (more <= 0) return <li key={sentence}>{warningText(line)}</li>;
        return (
          <li key={sentence}>
            {`${sentence}: ${names.slice(0, NAMES_SHOWN).join(", ")} `}
            <details><summary>and {more} more</summary><span className="pi-warning-names">{names.join(", ")}</span></details>
          </li>
        );
      })}
    </ul>
  );
}

/** "The plan": what each of the selected characters' planets should run, and what that comes to. */
export function PlanSection({ plan, coloniesPerDay, settings, market, index, systems, selectedKey, opener, onSelect }: {
  /** Null when nobody is selected. */
  plan: Plan | null;
  /** What the colonies make now; null when there are none. */
  coloniesPerDay: ColoniesTotal | null;
  settings: PlannerSettings;
  market: PiMarketData;
  index: ProductIndex;
  /** Those in use. */
  systems: PiSystem[];
  /** The slot whose panel is open, by its key from `slotsWithKeys`. */
  selectedKey: string | null;
  opener: Ref<HTMLButtonElement>;
  onSelect: (key: string) => void;
}) {
  return (
    <section className="yo-card pi-ranking pi-plan" aria-labelledby="pi-plan-title">
      <div className="yo-card-head">
        <h2 id="pi-plan-title" className="yo-card-title">The plan</h2>
        <span className="yo-card-meta">The best-paid setup that still fits, slot by slot, in ISK after taxes and fees</span>
      </div>
      {plan === null ? <p className="yo-empty">Select at least one character to plan for.</p> : (
        <>
          <Totals plan={plan} />
          {coloniesPerDay === null ? null : (
            <div className="pi-foot"><p>{coloniesText(coloniesPerDay)}</p></div>
          )}
          <Warnings warnings={plan.warnings} index={index} settings={settings} systems={systems} />
          {plan.characters.map(({ character, slots, empty }) => (
            <div key={character.id} className="pi-plan-character">
              <div className="yo-card-head">
                <h3 id={`pi-plan-${character.id}`} className="yo-card-title">{character.name}</h3>
                <span className="yo-card-meta">{`${slots.length} of ${character.planets} planet${character.planets === 1 ? "" : "s"} used`}</span>
              </div>
              <table role="table" className="pi-table is-plan" aria-labelledby={`pi-plan-${character.id}`}>
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col" role="columnheader" className="pi-kind">Setup</th>
                    <th scope="col" role="columnheader">Product</th>
                    <th scope="col" role="columnheader">Where</th>
                    <th scope="col" role="columnheader" className="pi-num">Profit per day</th>
                    <th scope="col" role="columnheader" className="pi-num">Hauling per reset</th>
                    <th scope="col" role="columnheader" className="pi-template">Template</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {slotsWithKeys(slots).map(({ key, slot }) => {
                    const { spec, assumptions } = slot.result;
                    const selected = key === selectedKey;
                    return (
                      <RankingRow key={key} selected={selected} onSelect={() => onSelect(key)}>
                        <td role="cell" className="pi-kind">{KIND_LABEL[spec.kind]}</td>
                        <ProductCell typeId={spec.productId} name={nameOf(index, spec.productId)} selected={selected} opener={opener} />
                        <td role="cell" className="pi-from">
                          {placeOf(slot, systems)}
                          {slot.chainProductId === null ? null : (
                            <>{" "}<span className="pi-only">share of the {nameOf(index, slot.chainProductId)} chain</span></>
                          )}
                        </td>
                        <td role="cell" className="pi-num pi-main" data-label="Profit">{piMoney(slot.profit)}<Mark on={isAssumed(slot)} /></td>
                        <td role="cell" className="pi-num pi-haul">{haulText(slotHaul(slot))}<RateMark assumptions={assumptions} /></td>
                        <TemplateCell result={slot.result} ccLevel={character.ccLevel} market={market} index={index} settings={settings} />
                      </RankingRow>
                    );
                  })}
                  {Array.from({ length: empty }, (_, i) => (
                    <tr key={`empty:${i}`} role="row" className="pi-row is-empty"><td role="cell" colSpan={6}>Empty</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
