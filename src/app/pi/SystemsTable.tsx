"use client";
import { piMoney, planetLabel } from "../../lib/pi/format.js";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import { MAX_SYSTEMS, type PlannerSettings } from "../../lib/pi/planner/settings.js";
import { SCORE_PLANETS, type SystemScore } from "../../lib/pi/planner/systems.js";
import { ASSUMED_NOTE, inUseText, nameOf, noneInRangeText, planetCounts } from "../../lib/pi/planner/words.js";
import type { PiPlanetType, PiSystem } from "../../lib/pi/types.js";
import { secClass, secText } from "../../lib/view/format.js";
import { Mark, RankingRow, useRanking, type Figures } from "./Ranking.js";
import type { FailedSave } from "./use-observations.js";

const DASH = "—";
const TOP = 10;
const FIGURES: Figures<SystemScore> = {
  security: ({ system }) => system.security,
  jumps: ({ system }) => system.jumps,
  lowsecJumps: ({ system }) => system.lowsecJumps,
  // Nothing makes a profit there: a dash, and last whichever way the column is sorted.
  score: ({ score }) => (score > 0 ? score : null),
};

/** A reading that could not be saved. Its own row may belong to a system no longer on show. */
function FailedLine({ failed: { planetId, typeId, reason }, systems, index, onDismiss }: {
  failed: FailedSave;
  systems: PiSystem[];
  index: ProductIndex;
  onDismiss: () => void;
}) {
  const [name = "a planet"] = systems.flatMap((s) => s.planets.filter((p) => p.id === planetId).map((p) => planetLabel(s.name, p.index)));
  const what = `${typeId === null ? "customs tax" : `${nameOf(index, typeId)} reading`} for ${name}`;
  return (
    <div className="pi-failed">
      <p role="status" className="yo-bad">{`Could not save the ${what}: ${reason}`}</p>
      <button type="button" className="yo-btn pi-close" aria-label={`Dismiss: ${what}`} onClick={onDismiss}>Dismiss</button>
    </div>
  );
}

/** "Where": the low-sec systems in range, by what one character could earn there. */
export function SystemsTable({ systems, scored, chosen, settings, index, planetTypes, failed, onDismiss, selectedId, onSelect, onToggle }: {
  /** Every system the server knows, in range or not. */
  systems: PiSystem[];
  /** Those in range. */
  scored: SystemScore[];
  /** Those in use. */
  chosen: SystemScore[];
  settings: PlannerSettings;
  index: ProductIndex;
  planetTypes: PiPlanetType[];
  failed: FailedSave[];
  onDismiss: (row: string) => void;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onToggle: (id: number) => void;
}) {
  const { shown, header, showAll } = useRanking(scored, FIGURES, "score", TOP);
  const isTicked = ({ system }: SystemScore) => settings.systemIds.includes(system.id);
  const byDefault = !chosen.some(isTicked);
  const full = !byDefault && chosen.length >= MAX_SYSTEMS;

  return (
    <section className="yo-card pi-ranking">
      <div className="yo-card-head">
        <h2 id="pi-systems-title" className="yo-card-title">Where</h2>
        <span className="yo-card-meta">Low-sec near Jita, scored on one character&apos;s best {SCORE_PLANETS} planets</span>
      </div>
      {scored.length === 0 ? <p className="yo-empty">{noneInRangeText(systems, settings.maxJumps)}</p> : (
        <>
          <table role="table" className="pi-table is-systems" aria-labelledby="pi-systems-title">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Use</th>
                <th scope="col" role="columnheader">System</th>
                {header("security", "Security")}
                {header("jumps", "Jumps")}
                {header("lowsecJumps", "Low-sec jumps")}
                <th scope="col" role="columnheader">Planets</th>
                {header("score", "Score per day")}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {shown.map((row) => {
                const { system, score, assumed } = row;
                const ticked = isTicked(row);
                const selected = system.id === selectedId;
                return (
                  <RankingRow key={system.id} selected={selected} onSelect={() => onSelect(system.id)}>
                    {/* Ticking a system does not select its row. */}
                    <td role="cell" className="pi-use" onClick={(e) => e.stopPropagation()}>
                      <label className="pi-character">
                        <input
                          type="checkbox" aria-label={`Use ${system.name}`} checked={ticked} disabled={full && !ticked}
                          onChange={() => onToggle(system.id)}
                        />
                      </label>
                    </td>
                    <td role="cell" className="pi-product">
                      <button type="button" className="pi-row-button" aria-pressed={selected}>{system.name}</button>
                      {byDefault && row === chosen[0] ? <>{" "}<span className="yo-tag">in use</span></> : null}
                    </td>
                    <td role="cell" className="pi-num" data-label="Security"><span className={secClass(system.security)}>{secText(system.security)}</span></td>
                    <td role="cell" className="pi-num" data-label="Jumps">{system.jumps}</td>
                    <td role="cell" className="pi-num" data-label="Low-sec jumps">{system.lowsecJumps}</td>
                    <td role="cell" className="pi-from">{planetCounts(system, planetTypes)}</td>
                    <td role="cell" className="pi-num pi-main" data-label="Score">{score > 0 ? piMoney(score) : DASH}<Mark on={assumed} /></td>
                  </RankingRow>
                );
              })}
            </tbody>
          </table>
          <div className="pi-foot pi-ranking-foot">
            <div>
              {shown.some((s) => s.assumed) ? <p>{ASSUMED_NOTE}</p> : null}
              <p>{inUseText(chosen, byDefault)}</p>
              {full ? <p>{`${MAX_SYSTEMS} systems at most`}</p> : null}
            </div>
            {showAll}
          </div>
        </>
      )}
      {failed.map((f) => <FailedLine key={f.row} failed={f} systems={systems} index={index} onDismiss={() => onDismiss(f.row)} />)}
    </section>
  );
}
