"use client";
import type { Ref } from "react";
import { piMoney } from "../../lib/pi/format.js";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import type { SetupResult } from "../../lib/pi/planner/setups.js";
import type { PiPlanetType } from "../../lib/pi/types.js";
import { Money, ProductCell, RankingFoot, RankingRow, useRanking, type Figures } from "./Ranking.js";
import { haulText, KIND_LABEL, nameOf, setupFrom } from "./words.js";

const TOP = 15;
const FIGURES: Figures<SetupResult> = {
  profit: (r) => r.profit,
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
  const skipped = skippedForPrice === 0 ? null : <p>{`${skippedForPrice} setup${skippedForPrice === 1 ? "" : "s"} left out: a price is missing`}</p>;

  return (
    <section className="yo-card pi-ranking">
      <div className="yo-card-head">
        <h2 id="pi-setups-title" className="yo-card-title">What to make</h2>
        <span className="yo-card-meta">One planet, in ISK after taxes and fees</span>
      </div>
      {setups.length === 0 ? (
        <>
          <p className="yo-empty">{skippedForPrice === 0 ? "No setup fits the command centre." : "No setup can be ranked."}</p>
          {skipped === null ? null : <div className="pi-foot">{skipped}</div>}
        </>
      ) : (
        <>
          <table className="pi-table" aria-labelledby="pi-setups-title">
            <thead>
              <tr>
                <th scope="col">Setup</th>
                <th scope="col">Product</th>
                <th scope="col">From</th>
                {header("profit", "Profit per day")}
                {header("haul", "Hauling per reset")}
                {header("cost", "Setup cost")}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const { id, kind, productId } = r.spec;
                const selected = id === selectedId;
                return (
                  <RankingRow key={id} selected={selected} onSelect={() => onSelect(id)}>
                    <td className="pi-kind">{KIND_LABEL[kind]}</td>
                    <ProductCell typeId={productId} name={nameOf(index, productId)} selected={selected} opener={opener} />
                    <td className="pi-from">{setupFrom(r.spec, index, planetTypes)}</td>
                    <td className="pi-num pi-main" data-label="Profit"><Money value={r.profit} assumptions={r.assumptions} /></td>
                    <td className="pi-num pi-haul">{haulText(r)}</td>
                    <td className="pi-num" data-label="Setup cost">{piMoney(r.fit.cost)}</td>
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
