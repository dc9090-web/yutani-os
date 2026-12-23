"use client";
import { useState, type ReactNode, type Ref } from "react";
import { piMoney } from "../../lib/pi/format.js";
import type { Assumption } from "../../lib/pi/planner/setups.js";

/** The figures a table can be sorted by. A row without one (null) comes last either way. */
export type Figures<T> = Record<string, (row: T) => number | null>;

/**
 * A table's rows by one of its figures, highest first until the same header is clicked again, and only
 * the first `top` until the rest is asked for.
 */
export function useRanking<T>(rows: T[], figures: Figures<T>, initial: string, top: number) {
  const [sort, setSort] = useState({ by: initial, ascending: false });
  const [all, setAll] = useState(false);
  const figure = figures[sort.by]!;
  const sorted = [...rows].sort((a, b) => {
    const [x, y] = [figure(a), figure(b)];
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return sort.ascending ? x - y : y - x;
  });

  /** The header cell of one figure. A plain function, not a component, so the button keeps its focus. */
  const header = (by: string, label: string, className = "") => {
    const active = sort.by === by;
    return (
      <th scope="col" role="columnheader" className={`pi-num ${className}`.trim()} aria-sort={active ? (sort.ascending ? "ascending" : "descending") : undefined}>
        <button type="button" className="pi-sort" onClick={() => setSort({ by, ascending: active && !sort.ascending })}>
          {label}
          <span className="pi-sort-mark" aria-hidden="true">{active ? (sort.ascending ? "▲" : "▼") : ""}</span>
        </button>
      </th>
    );
  };
  const showAll = rows.length <= top ? null : (
    <button type="button" className="yo-btn" onClick={() => setAll(!all)}>{all ? `Show top ${top}` : `Show all ${rows.length}`}</button>
  );
  return { shown: all ? sorted : sorted.slice(0, top), header, showAll };
}

/** The asterisk of a figure that rests on an assumption; an empty slot for any other. */
export function Mark({ on }: { on: boolean }) {
  return <span className="pi-asterisk">{on ? "*" : ""}</span>;
}

/** What the asterisk means under "Where", whose figures lose it only once rate and tax were both read in-game. */
export const ASSUMED_NOTE = "* rests on an assumed extraction rate or customs tax";

/** The asterisk of a figure that rests on the assumed extraction rate. */
export function RateMark({ assumptions }: { assumptions: Assumption[] }) {
  return <Mark on={assumptions.includes("rate")} />;
}

/** ISK, a loss in the "bad" colour, marked when it rests on the assumed extraction rate. */
export function Money({ value, assumptions }: { value: number; assumptions: Assumption[] }) {
  return (
    <>
      <span className={value < 0 ? "yo-bad" : undefined}>{piMoney(value)}</span>
      <RateMark assumptions={assumptions} />
    </>
  );
}

/** A row that opens its panel. The click handler covers the product's button inside it, and so the keyboard. */
export function RankingRow({ selected, onSelect, children }: { selected: boolean; onSelect: () => void; children: ReactNode }) {
  return <tr role="row" className="pi-row" data-selected={selected || undefined} onClick={onSelect}>{children}</tr>;
}

export function ProductCell({ typeId, name, selected, opener }: {
  typeId: number;
  name: string;
  selected: boolean;
  opener: Ref<HTMLButtonElement>;
}) {
  return (
    <td role="cell" className="pi-product">
      <span className="pi-product-name">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`https://images.evetech.net/types/${typeId}/icon?size=32`} alt="" className="yo-tile pi-icon" loading="lazy" />
        {/* No handler of its own: the click reaches the row. */}
        <button type="button" ref={selected ? opener : undefined} className="pi-row-button" aria-pressed={selected}>{name}</button>
      </span>
    </td>
  );
}

function LeftOut({ count, noun }: { count: number; noun: string }) {
  return <p>{`${count} ${noun}${count === 1 ? "" : "s"} left out: a price is missing`}</p>;
}

/** In place of a table without rows: why there are none, and what was left out. */
export function EmptyRanking({ children, leftOut, noun }: { children: string; leftOut: number; noun: string }) {
  return (
    <>
      <p className="yo-empty">{children}</p>
      {leftOut === 0 ? null : <div className="pi-foot"><LeftOut count={leftOut} noun={noun} /></div>}
    </>
  );
}

/** What the figures rest on, what was left out, and the "show all" control. */
export function RankingFoot({ marked, leftOut, noun, showAll }: { marked: boolean; leftOut: number; noun: string; showAll: ReactNode }) {
  return (
    <div className="pi-foot pi-ranking-foot">
      <div>
        {marked ? <p>* rests on the assumed extraction rate</p> : null}
        <p>Every profit rests on an assumed customs tax</p>
        {leftOut === 0 ? null : <LeftOut count={leftOut} noun={noun} />}
      </div>
      {showAll}
    </div>
  );
}
