"use client";
import { useEffect, useMemo, type ReactNode, type Ref } from "react";
import { colonyFlow, type ColonyFlow } from "../../lib/pi/colonies/flow.js";
import { programOf } from "../../lib/pi/colonies/program.js";
import { byAttention, colonyAttention, type Attention } from "../../lib/pi/colonies/status.js";
import { indexesOf, totalValue } from "../../lib/pi/colonies/total.js";
import type { Colony, ColonyCharacter, PiColoniesData } from "../../lib/pi/colonies/types.js";
import { colonyValue } from "../../lib/pi/colonies/value.js";
import { piMoney } from "../../lib/pi/format.js";
import { indexProducts, type ProductIndex } from "../../lib/pi/planner/fit.js";
import type { PiMarketData } from "../../lib/pi/types.js";
import { relativeTime, secClass, secText } from "../../lib/view/format.js";
import { attentionText } from "./colony-words.js";
import { ColonyPanel } from "./ColonyPanel.js";
import { isDocked, usePanel } from "./PanelShell.js";
import { Mark, RankingRow } from "./Ranking.js";
import { ScopeNotice } from "./ScopeNotice.js";
import { useNow } from "./use-now.js";
import { nameOf } from "./words.js";

const DASH = "—";

/** A colony and what follows from it at the moment shown. */
interface Row {
  key: string;
  colony: Colony;
  flow: ColonyFlow;
  attention: Attention;
  /** `attention` in words. */
  needs: string;
  /** ISK a day; null when no export has a price. */
  perDay: number | null;
  unpriced: number[];
}

function rowsAt(colonies: Colony[], { recipes, prices }: ReturnType<typeof indexesOf>, now: number): Row[] {
  return colonies.map((colony): Row => {
    const flow = colonyFlow(colony, recipes, now);
    const attention = colonyAttention(colony, flow, now);
    const { perDay, unpriced } = colonyValue(flow, prices);
    return {
      key: `${colony.characterId}:${colony.planetId}`, colony, flow, attention,
      needs: attentionText(attention, now, flow.unknownFactories > 0),
      perDay, unpriced,
    };
  }).sort(byAttention);
}

function Figure({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className="pi-figure">
      <dt className="yo-label">{label}</dt>{" "}
      <dd>{children}</dd>
      {note === undefined ? null : <>{" "}<dd className="pi-figure-note">{note}</dd></>}
    </div>
  );
}

/** Slots in use, the colony to open next and the estimate, then each character's own slots and last check. */
function Summary({ rows, characters, now }: { rows: Row[]; characters: ColonyCharacter[]; now: number }) {
  const next = rows.find((r) => r.attention.atMs !== null);
  const { perDay, someUnpriced } = totalValue(rows);
  const used = (id: number) => rows.filter((r) => r.colony.characterId === id).length;

  return (
    <section className="yo-card" aria-label="Summary">
      <dl className="pi-figures">
        <Figure label="Colonies"><span className="yo-mono">{`${rows.length} of ${characters.reduce((sum, c) => sum + c.planets, 0)}`}</span></Figure>
        <Figure label="Next">{next === undefined ? DASH : `${next.colony.characterName} · ${next.colony.planetName} · ${next.needs}`}</Figure>
        <Figure label="Estimated ISK a day" note={`before customs tax and fees${someUnpriced ? " · some goods have no price" : ""}`}>
          <span className="yo-mono">{rows.length === 0 || perDay === null ? DASH : piMoney(perDay)}</span>
        </Figure>
      </dl>
      <ul className="pi-notes" aria-label="Characters">
        {characters.map(({ id, name, planets, checkedAt }) => (
          <li key={id}>
            {`${name} · ${used(id)} of ${planets} colonies · ${checkedAt === null ? "not checked yet" : `checked ${relativeTime(new Date(checkedAt), new Date(now))}`}`}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Whether the row shows a figure that is short of some goods. */
const leavesOut = ({ perDay, unpriced }: Row): boolean => perDay !== null && unpriced.length > 0;

/** Names of the goods, comma-separated, each once; a dash for none. */
const goods = (typeIds: number[], index: ProductIndex): string =>
  [...new Set(typeIds)].map((id) => nameOf(index, id)).join(", ") || DASH;

function ColoniesTable({ rows, index, now, selectedKey, opener, onSelect }: {
  rows: Row[];
  index: ProductIndex;
  now: number;
  selectedKey: string | null;
  opener: Ref<HTMLButtonElement>;
  onSelect: (key: string) => void;
}) {
  return (
    <section className="yo-card pi-ranking">
      <div className="yo-card-head">
        <h2 id="pi-colonies-title" className="yo-card-title">Your colonies</h2>
        <span className="yo-card-meta">The one that needs you soonest first</span>
      </div>
      <table role="table" className="pi-table is-colonies" aria-labelledby="pi-colonies-title">
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">Character</th>
            <th scope="col" role="columnheader">Planet</th>
            <th scope="col" role="columnheader">Type</th>
            <th scope="col" role="columnheader" className="pi-num">Level</th>
            <th scope="col" role="columnheader">Extracting</th>
            <th scope="col" role="columnheader">Making</th>
            <th scope="col" role="columnheader">Needs you</th>
            <th scope="col" role="columnheader" className="pi-num">ISK a day</th>
            <th scope="col" role="columnheader" className="pi-num">Seen in game</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((row) => {
            const { key, colony, flow, attention, needs, perDay } = row;
            const selected = key === selectedKey;
            const extracted = colony.extractors.flatMap((e) => programOf(e)?.productTypeId ?? []);
            return (
              <RankingRow key={key} selected={selected} onSelect={() => onSelect(key)}>
                <td role="cell" className="pi-kind" data-label="Character">{colony.characterName}</td>
                <td role="cell" className="pi-product">
                  {/* No handler of its own: the click reaches the row. */}
                  <button type="button" ref={selected ? opener : undefined} className="pi-row-button" aria-pressed={selected}>{colony.planetName}</button>
                  {" "}<span className={`yo-mono pi-security ${secClass(colony.security)}`}>{secText(colony.security)}</span>
                </td>
                <td role="cell" className="pi-kind" data-label="Type">{colony.planetType}</td>
                <td role="cell" className="pi-num" data-label="Level">{colony.ccLevel}</td>
                <td role="cell" className="pi-from" data-label="Extracting">{goods(extracted, index)}</td>
                <td role="cell" className="pi-from" data-label="Making">{goods(flow.exports.map((e) => e.typeId), index)}</td>
                <td role="cell" className="pi-needs" data-label="Needs you"><span className={`pi-attention-${attention.state}`}>{needs}</span></td>
                <td role="cell" className="pi-num pi-main" data-label="ISK a day">
                  {perDay === null ? DASH : <span className={perDay < 0 ? "yo-bad" : undefined}>{piMoney(perDay)}</span>}
                  {leavesOut(row) ? <Mark on /> : null}
                </td>
                <td role="cell" className="pi-num" data-label="Seen in game">{relativeTime(new Date(colony.lastUpdate), new Date(now))}</td>
              </RankingRow>
            );
          })}
        </tbody>
      </table>
      <div className="pi-foot">
        <div>
          {rows.some(leavesOut) ? <p>* leaves out goods with no price</p> : null}
          <p>ISK a day is before customs tax and fees.</p>
          <p>EVE only updates a colony when you open that planet in game, so stock is as of &quot;Seen in game&quot;. Extractor timers stay exact.</p>
        </div>
      </div>
    </section>
  );
}

/** The PI page's Colonies tab: which planet needs its owner next, what each makes, and what that is worth. */
export function PiColonies({ data: { characters, colonies }, market, now: initial }: {
  data: PiColoniesData;
  market: PiMarketData;
  /** The server's moment, in milliseconds. */
  now: number;
}) {
  const now = useNow(initial);
  const { selected: openKey, select, opener, close } = usePanel<string>();

  // As on the Planner tab: the docked panel can open on top of the row that was just clicked.
  useEffect(() => { if (openKey !== null && isDocked()) opener.current?.scrollIntoView?.({ block: "nearest" }); }, [openKey, opener]);

  const index = useMemo(() => indexProducts(market.products), [market]);
  const indexes = useMemo(() => indexesOf(market.products), [market]);
  const rows = useMemo(() => rowsAt(colonies, indexes, now), [colonies, indexes, now]);
  const open = rows.find((r) => r.key === openKey);

  return (
    <>
      <ScopeNotice names={characters.filter((c) => !c.hasScope).map((c) => c.name)} />
      <Summary rows={rows} characters={characters} now={now} />
      {rows.length === 0 ? (
        <div className="yo-card">
          <p className="page-sub">No colonies yet. When a character sets one up in game, it appears here within about half an hour.</p>
        </div>
      ) : (
        <ColoniesTable
          rows={rows} index={index} now={now} selectedKey={openKey} opener={opener}
          onSelect={(key) => select(key === openKey ? null : key)}
        />
      )}
      {open === undefined ? null : (
        <ColonyPanel colony={open.colony} flow={open.flow} unpriced={open.unpriced} prices={indexes.prices} index={index} now={now} onClose={close} />
      )}
    </>
  );
}
