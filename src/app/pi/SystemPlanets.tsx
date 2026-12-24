"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { piMoney, planetLabel } from "../../lib/pi/format.js";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import { rawsOn } from "../../lib/pi/planner/setups.js";
import type { PlanetBest, SystemScore } from "../../lib/pi/planner/systems.js";
import { ASSUMED_NOTE, nameOf, planetName } from "../../lib/pi/planner/words.js";
import type { PiMarketData, PiObservations } from "../../lib/pi/types.js";
import { ObservationFields } from "./ObservationFields.js";
import { Mark } from "./Ranking.js";
import type { SaveObservation } from "./use-observations.js";

const DASH = "—";

interface Shared {
  market: PiMarketData;
  index: ProductIndex;
  observations: PiObservations;
  onSave: SaveObservation;
  /** A row's failed save no longer matters. */
  onForget: (row: string) => void;
}

/** One planet: a row, and under it, folded away until asked for, the fields for its readings. */
function Planet({ planet, best, name, market, index, observations, onSave, onForget }: PlanetBest & Shared & { name: string }) {
  const fieldsId = useId();
  const raws = [...rawsOn(market, planet.typeId)];
  const observed = observations.planets.some((p) => p.planetId === planet.id)
    || observations.resources.some((r) => r.planetId === planet.id && raws.includes(r.typeId));
  const [wanted, setWanted] = useState(observed);
  const [unsaved, setUnsaved] = useState<ReadonlySet<string>>(new Set());
  // What is not stored yet stays in sight.
  const open = wanted || unsaved.size > 0;
  const onUnsaved = useCallback((row: string, isUnsaved: boolean) => setUnsaved((rows) => {
    if (rows.has(row) === isUnsaved) return rows;
    return new Set(isUnsaved ? [...rows, row] : [...rows].filter((r) => r !== row));
  }), []);
  const profits = best !== null && best.profit > 0;

  return (
    <tbody role="rowgroup">
      <tr role="row" className="pi-row is-planet">
        <th scope="row" role="rowheader" className="pi-product">
          {name}{observed ? <>{" "}<span className="yo-tag">observed</span></> : null}
        </th>
        <td role="cell" className="pi-kind">{planetName(market.planetTypes, planet.typeId)}</td>
        <td role="cell" className="pi-from">{profits ? nameOf(index, best.spec.productId) : DASH}</td>
        <td role="cell" className="pi-num pi-main" data-label="Profit">
          {profits ? piMoney(best.profit) : DASH}<Mark on={profits && best.assumptions.length > 0} />
        </td>
        <td role="cell" className="pi-fold">
          <button
            type="button" className="yo-btn pi-close" aria-label={`Readings, ${name}`} aria-expanded={open} aria-controls={fieldsId}
            onClick={() => setWanted(!open)}
          >
            Readings
          </button>
        </td>
      </tr>
      {/* Typing asks for the fields: they do not fold by themselves once an edit is put right. */}
      <tr role="row" id={fieldsId} className="pi-observations-row" hidden={!open} onChange={() => setWanted(true)}>
        <td role="cell" colSpan={5}>
          <ObservationFields
            planet={planet} name={name} raws={raws} index={index} observations={observations}
            onSave={onSave} onUnsaved={onUnsaved} onForget={onForget}
          />
        </td>
      </tr>
    </tbody>
  );
}

/** The selected system's planets: what each is best used for, and the fields for what the owner reads there. */
export function SystemPlanets({ scored: { system, planets }, ...shared }: { scored: SystemScore } & Shared) {
  const head = useRef<HTMLDivElement>(null);
  useEffect(() => { head.current?.scrollIntoView?.({ block: "nearest" }); }, [system.id]);

  return (
    <section className="yo-card pi-ranking pi-system">
      <div ref={head} className="yo-card-head">
        <h3 id="pi-system-title" className="yo-card-title">Planets in {system.name}</h3>
        <span className="yo-card-meta">Enter what the game shows under Readings, and it replaces the assumed figures</span>
      </div>
      {planets.length === 0 ? <p className="yo-empty">No planet here can hold a colony.</p> : (
        <>
          <table role="table" className="pi-table is-planets" aria-labelledby="pi-system-title">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Planet</th>
                <th scope="col" role="columnheader">Type</th>
                <th scope="col" role="columnheader">Best extraction setup</th>
                <th scope="col" role="columnheader" className="pi-num">Profit per day</th>
                <th scope="col" role="columnheader" className="pi-fold">In-game</th>
              </tr>
            </thead>
            {planets.map((p) => <Planet key={p.planet.id} {...p} {...shared} name={planetLabel(system.name, p.planet.index)} />)}
          </table>
          {planets.some(({ best }) => best !== null && best.profit > 0 && best.assumptions.length > 0) ? (
            <div className="pi-foot"><p>{ASSUMED_NOTE}</p></div>
          ) : null}
        </>
      )}
    </section>
  );
}
