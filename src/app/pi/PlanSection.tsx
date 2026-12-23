"use client";
import type { ReactNode, Ref } from "react";
import { piMoney } from "../../lib/pi/format.js";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import type { Plan, PlanSlot } from "../../lib/pi/planner/plan.js";
import { HIGHTECH_PLANET_NAMES } from "../../lib/pi/planner/rules.js";
import type { PlannerSettings } from "../../lib/pi/planner/settings.js";
import { slotsWithKeys } from "../../lib/pi/planner/view.js";
import type { PiSystem } from "../../lib/pi/types.js";
import { ASSUMED_NOTE, Mark, ProductCell, RankingRow, RateMark } from "./Ranking.js";
import { haulText, KIND_LABEL, nameOf, planetLabel, planWarningText, slotHaul } from "./words.js";

/** A share of a chain rests on the taxes, and nearly always the rates, of the chain's other planets too. */
const isAssumed = ({ chainProductId, result }: PlanSlot): boolean => chainProductId !== null || result.assumptions.length > 0;

/** "Tama IV", or what kind of high-sec planet a factory needs. */
function placeOf({ place, result }: PlanSlot, systems: PiSystem[]): string {
  if (place === null) return `Any high-sec ${result.spec.needsHightechPlanet ? `${HIGHTECH_PLANET_NAMES.join(" or ")} ` : ""}planet`;
  const system = systems.find((s) => s.id === place.systemId);
  const planet = system?.planets.find((p) => p.id === place.planetId);
  return system && planet ? planetLabel(system.name, planet.index) : `Planet ${place.planetId}`;
}

function Figure({ label, children }: { label: string; children: ReactNode }) {
  return <div className="pi-figure"><dt className="yo-label">{label}</dt><dd className="yo-mono">{children}</dd></div>;
}

/** What the whole plan comes to. */
function Totals({ plan: { totals, characters }, own }: { plan: Plan; own: boolean }) {
  const slots = characters.flatMap((c) => c.slots);
  const assumed = slots.some(isAssumed);
  const rate = slots.some((s) => s.result.assumptions.includes("rate"));
  const notes = [
    assumed && ASSUMED_NOTE,
    own && "Hauling counts goods moved between your own planets twice: out of one planet and into the next.",
    slots.some((s) => s.chainProductId !== null) && "A chain's profit is shared evenly across its planets.",
  ].filter((note) => note !== false);
  return (
    <>
      <dl className="pi-figures">
        <Figure label="Profit per day">{piMoney(totals.profitPerDay)}<Mark on={assumed} /></Figure>
        <Figure label="Profit per month">{piMoney(totals.profitPerMonth)}<Mark on={assumed} /></Figure>
        <Figure label="Setup cost, once">{piMoney(totals.setupCost)}<Mark on={rate} /></Figure>
        <Figure label="Hauling per reset">{haulText(totals)}<Mark on={rate} /></Figure>
        <Figure label="Working capital">{piMoney(totals.workingCapital)}</Figure>
      </dl>
      {notes.length === 0 ? null : <div className="pi-foot"><div>{notes.map((note) => <p key={note}>{note}</p>)}</div></div>}
    </>
  );
}

/** "The plan": what each of the selected characters' planets should run, and what that comes to. */
export function PlanSection({ plan, settings, index, systems, selectedKey, opener, onSelect }: {
  /** Null when nobody is selected. */
  plan: Plan | null;
  settings: PlannerSettings;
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
          <Totals plan={plan} own={settings.inputs === "own"} />
          {plan.warnings.length === 0 ? null : (
            <ul className="pi-warnings" aria-label="Warnings">
              {plan.warnings.map((w) => {
                const sentence = planWarningText(w, index, settings);
                return <li key={sentence}>{sentence}</li>;
              })}
            </ul>
          )}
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
                      </RankingRow>
                    );
                  })}
                  {Array.from({ length: empty }, (_, i) => (
                    <tr key={`empty:${i}`} role="row" className="pi-row is-empty"><td role="cell" colSpan={5}>Empty</td></tr>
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
