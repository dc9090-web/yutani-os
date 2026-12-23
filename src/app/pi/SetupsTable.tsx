"use client";
import type { Ref } from "react";
import { piMoney, piSignedPercent } from "../../lib/pi/format.js";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import { HIGHTECH_PLANET_NAMES } from "../../lib/pi/planner/rules.js";
import type { SetupResult } from "../../lib/pi/planner/setups.js";
import type { PiPlanetType } from "../../lib/pi/types.js";
import { LeftOut, Money, ProductCell, RankingFoot, RankingRow, RateMark, useRanking, type Figures } from "./Ranking.js";
import { haulText, KIND_LABEL, nameOf, setupFrom } from "./words.js";

const DASH = "—";
const TOP = 15;
/** Profit as a fraction of revenue. */
const margin = (r: SetupResult): number | null => (r.revenue === 0 ? null : r.profit / r.revenue);
const FIGURES: Figures<SetupResult> = {
  profit: (r) => r.profit,
  stock: (r) => r.workingCapital,
  margin,
  haul: (r) => r.haulInM3 + r.haulOutM3,
  cost: (r) => r.fit.cost,
};

/** "What to make": every way to run one planet, most profitable first. */
export function SetupsTable({ setups, skippedForPrice, index, planetTypes, selectedId, opener, onSelect }: {
  setups: SetupResult[];
  skippedForPrice: number;
  index: ProductIndex;
  planetTypes: PiPlanetType[];
  selectedId: string | null;
  opener: Ref<HTMLButtonElement>;
  onSelect: (id: string) => void;
}) {
  const { shown, header, showAll } = useRanking(setups, FIGURES, "profit", TOP);
  const skipped = <LeftOut count={skippedForPrice} noun="setup" />;

  return (
    <section className="yo-card pi-ranking">
      <div className="yo-card-head">
        <h2 id="pi-setups-title" className="yo-card-title">What to make</h2>
        <span className="yo-card-meta">One planet, in ISK after taxes and fees</span>
      </div>
      {setups.length === 0 ? (
        <>
          <p className="yo-empty">{skippedForPrice === 0 ? "No setup fits the command centre." : "No setup can be ranked."}</p>
          <div className="pi-foot">{skipped}</div>
        </>
      ) : (
        <>
          <table role="table" className="pi-table" aria-labelledby="pi-setups-title">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Setup</th>
                <th scope="col" role="columnheader">Product</th>
                <th scope="col" role="columnheader">From</th>
                {header("profit", "Profit per day")}
                {header("stock", "Stock needed")}
                {header("margin", "Margin")}
                {header("haul", "Hauling per reset")}
                {header("cost", "Setup cost")}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {shown.map((r) => {
                const { id, kind, productId, needsHightechPlanet } = r.spec;
                const share = margin(r);
                const selected = id === selectedId;
                return (
                  <RankingRow key={id} selected={selected} onSelect={() => onSelect(id)}>
                    <td role="cell" className="pi-kind">{KIND_LABEL[kind]}</td>
                    <ProductCell typeId={productId} name={nameOf(index, productId)} selected={selected} opener={opener} />
                    <td role="cell" className="pi-from">
                      {setupFrom(r.spec, index, planetTypes)}
                      {needsHightechPlanet ? <>{" "}<span className="pi-only">{HIGHTECH_PLANET_NAMES.join(" or ")} planet</span></> : null}
                    </td>
                    <td role="cell" className="pi-num pi-main" data-label="Profit"><Money value={r.profit} assumptions={r.assumptions} /></td>
                    <td role="cell" className="pi-num" data-label="Stock">{kind === "extract" ? DASH : piMoney(r.workingCapital)}</td>
                    <td role="cell" className="pi-num" data-label="Margin">{share === null ? DASH : piSignedPercent(share)}</td>
                    <td role="cell" className="pi-num pi-haul">{haulText(r)}<RateMark assumptions={r.assumptions} /></td>
                    <td role="cell" className="pi-num" data-label="Setup cost">{piMoney(r.fit.cost)}<RateMark assumptions={r.assumptions} /></td>
                  </RankingRow>
                );
              })}
            </tbody>
          </table>
          <RankingFoot marked={shown.some((r) => r.assumptions.includes("rate"))} showAll={showAll}>{skipped}</RankingFoot>
        </>
      )}
    </section>
  );
}
