"use client";
import { useEffect, useRef } from "react";
import { piMoney } from "../../lib/pi/format.js";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import { rawsOn } from "../../lib/pi/planner/setups.js";
import type { SystemScore } from "../../lib/pi/planner/systems.js";
import type { PiMarketData, PiObservations } from "../../lib/pi/types.js";
import { ObservationFields } from "./ObservationFields.js";
import { ASSUMED_NOTE, Mark } from "./Ranking.js";
import type { SaveObservation } from "./use-observations.js";
import { nameOf, planetLabel, planetName } from "./words.js";

const DASH = "—";

/** The selected system's planets: what each is best used for, and the fields for what the owner reads there. */
export function SystemPlanets({ scored, market, index, observations, onSave }: {
  scored: SystemScore;
  market: PiMarketData;
  index: ProductIndex;
  observations: PiObservations;
  onSave: SaveObservation;
}) {
  const { system, planets } = scored;
  const head = useRef<HTMLDivElement>(null);
  useEffect(() => { head.current?.scrollIntoView?.({ block: "nearest" }); }, [system.id]);

  const rows = planets.map(({ planet, best }) => {
    const raws = [...rawsOn(market, planet.typeId)];
    const observed = observations.planets.some((p) => p.planetId === planet.id)
      || observations.resources.some((r) => r.planetId === planet.id && raws.includes(r.typeId));
    return { planet, raws, observed, name: planetLabel(system.name, planet.index), best: best !== null && best.profit > 0 ? best : null };
  });

  return (
    <section className="yo-card pi-ranking pi-system">
      <div ref={head} className="yo-card-head">
        <h3 id="pi-system-title" className="yo-card-title">Planets in {system.name}</h3>
        <span className="yo-card-meta">Enter what the game shows, and it replaces the assumed figures</span>
      </div>
      {rows.length === 0 ? <p className="yo-empty">No planet here can hold a colony.</p> : (
        <>
          <table role="table" className="pi-table is-planets" aria-labelledby="pi-system-title">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Planet</th>
                <th scope="col" role="columnheader">Type</th>
                <th scope="col" role="columnheader">Best extraction setup</th>
                <th scope="col" role="columnheader" className="pi-num">Profit per day</th>
              </tr>
            </thead>
            {rows.map(({ planet, raws, observed, name, best }) => (
              <tbody key={planet.id} role="rowgroup">
                <tr role="row" className="pi-row is-planet">
                  <th scope="row" role="rowheader" className="pi-product">
                    {name}{observed ? <>{" "}<span className="yo-tag">observed</span></> : null}
                  </th>
                  <td role="cell" className="pi-kind">{planetName(market.planetTypes, planet.typeId)}</td>
                  <td role="cell" className="pi-from">{best === null ? DASH : nameOf(index, best.spec.productId)}</td>
                  <td role="cell" className="pi-num pi-main" data-label="Profit">
                    {best === null ? DASH : piMoney(best.profit)}<Mark on={best !== null && best.assumptions.length > 0} />
                  </td>
                </tr>
                <tr role="row" className="pi-observations-row">
                  <td role="cell" colSpan={4}>
                    <ObservationFields planet={planet} name={name} raws={raws} index={index} observations={observations} onSave={onSave} />
                  </td>
                </tr>
              </tbody>
            ))}
          </table>
          {rows.some(({ best }) => best !== null && best.assumptions.length > 0) ? <div className="pi-foot"><p>{ASSUMED_NOTE}</p></div> : null}
        </>
      )}
    </section>
  );
}
