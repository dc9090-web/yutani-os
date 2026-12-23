"use client";
import { useState, type ReactNode, type Ref } from "react";
import { piMoney } from "../../lib/pi/format.js";
import type { Assumption } from "../../lib/pi/planner/setups.js";

/** The figures a table can be sorted by. */
export type Figures<T> = Record<string, (row: T) => number>;

/**
 * A table's rows by one of its figures, highest first until the same header is clicked again, and only
 * the first `top` until the rest is asked for.
 */
export function useRanking<T>(rows: T[], figures: Figures<T>, initial: string, top: number) {
  const [sort, setSort] = useState({ by: initial, ascending: false });
  const [all, setAll] = useState(false);
  const figure = figures[sort.by]!;
  const sorted = [...rows].sort((a, b) => (sort.ascending ? figure(a) - figure(b) : figure(b) - figure(a)));

  /** The header cell of one figure. A plain function, not a component, so the button keeps its focus. */
  const header = (by: string, label: string) => {
    const active = sort.by === by;
    return (
      <th scope="col" className="pi-num" aria-sort={active ? (sort.ascending ? "ascending" : "descending") : undefined}>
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

/** ISK, a loss in the "bad" colour, with an asterisk when it rests on the assumed extraction rate. */
export function Money({ value, assumptions = [] }: { value: number; assumptions?: Assumption[] }) {
  return (
    <>
      <span className={value < 0 ? "yo-bad" : undefined}>{piMoney(value)}</span>
      <span className="pi-asterisk">{assumptions.includes("rate") ? "*" : ""}</span>
    </>
  );
}

/** A row that opens its panel. The click handler covers the product's button inside it, and so the keyboard. */
export function RankingRow({ selected, onSelect, children }: { selected: boolean; onSelect: () => void; children: ReactNode }) {
  return <tr className="pi-row" data-selected={selected || undefined} onClick={onSelect}>{children}</tr>;
}

export function ProductCell({ typeId, name, selected, opener }: {
  typeId: number;
  name: string;
  selected: boolean;
  opener: Ref<HTMLButtonElement>;
}) {
  return (
    <td className="pi-product">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`https://images.evetech.net/types/${typeId}/icon?size=32`} alt="" className="yo-tile pi-icon" loading="lazy" />
      {/* No handler of its own: the click reaches the row. */}
      <button type="button" ref={selected ? opener : undefined} className="pi-row-button" aria-pressed={selected}>{name}</button>
    </td>
  );
}

/** What the figures rest on, what was left out, and the "show all" control. */
export function RankingFoot({ marked, children, showAll }: { marked: boolean; children?: ReactNode; showAll: ReactNode }) {
  return (
    <div className="pi-foot pi-ranking-foot">
      <div>
        {marked ? <p>* rests on the assumed extraction rate</p> : null}
        <p>Every profit rests on an assumed customs tax</p>
        {children}
      </div>
      {showAll}
    </div>
  );
}
