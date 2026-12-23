"use client";
import type { Ref } from "react";
import type { ChainResult } from "../../lib/pi/planner/chains.js";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import { LeftOut, Money, ProductCell, RankingFoot, RankingRow, RateMark, useRanking, type Figures } from "./Ranking.js";
import { nameOf } from "./words.js";

const TOP = 10;
const FIGURES: Figures<ChainResult> = {
  planets: (r) => r.planets,
  profit: (r) => r.profit,
  perPlanet: (r) => r.profitPerPlanet,
};

/** "Make it all yourself": what a product earns when the user's own extraction feeds every factory. */
export function ChainsTable({ chains, skippedForPrice, index, selectedId, opener, onSelect }: {
  chains: ChainResult[];
  skippedForPrice: number;
  index: ProductIndex;
  selectedId: number | null;
  opener: Ref<HTMLButtonElement>;
  onSelect: (productId: number) => void;
}) {
  const { shown, header, showAll } = useRanking(chains, FIGURES, "perPlanet", TOP);

  const skipped = <LeftOut count={skippedForPrice} noun="product" />;

  return (
    <section className="yo-card pi-ranking">
      <div className="yo-card-head">
        <h2 id="pi-chains-title" className="yo-card-title">Make it all yourself</h2>
        <span className="yo-card-meta">Nothing bought, in ISK after taxes and fees</span>
      </div>
      {chains.length === 0 ? (
        <>
          <p className="yo-empty">No product can be made and priced this way.</p>
          <div className="pi-foot">{skipped}</div>
        </>
      ) : (
        <>
          <table role="table" className="pi-table is-chains" aria-labelledby="pi-chains-title">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Product</th>
                {header("planets", "Planets")}
                {header("profit", "Profit per day")}
                {header("perPlanet", "Per planet per day")}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {shown.map((r) => {
                const selected = r.productId === selectedId;
                return (
                  <RankingRow key={r.productId} selected={selected} onSelect={() => onSelect(r.productId)}>
                    <ProductCell typeId={r.productId} name={nameOf(index, r.productId)} selected={selected} opener={opener} />
                    <td role="cell" className="pi-num" data-label="Planets">{r.planets.toFixed(1)}<RateMark assumptions={r.assumptions} /></td>
                    <td role="cell" className="pi-num" data-label="Profit"><Money value={r.profit} assumptions={r.assumptions} /></td>
                    <td role="cell" className="pi-num pi-main" data-label="Per planet"><Money value={r.profitPerPlanet} assumptions={r.assumptions} /></td>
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
