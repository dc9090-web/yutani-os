"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { piCellPrice } from "../../lib/pi/format.js";
import { PI_TIER_LABELS } from "../../lib/pi/groups.js";
import { inputsOf, priceFor, producible, usedIn } from "../../lib/pi/relations.js";
import type { PiMarketData, PiPriceMode } from "../../lib/pi/types.js";
import { PiPanel } from "./PiPanel.js";

const MODES: { id: PiPriceMode; label: string }[] = [
  { id: "sell", label: "Sell" }, { id: "buy", label: "Buy" }, { id: "split", label: "Split" },
];
const MODE_KEY = "pi.priceMode";
const PLANETS_KEY = "pi.planets";

/** Storage can be blocked by the browser; the page then just forgets its settings. */
function store(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* not remembered */ }
}

function storedMode(): PiPriceMode | null {
  try {
    const raw = localStorage.getItem(MODE_KEY);
    return MODES.find((m) => m.id === raw)?.id ?? null;
  } catch { return null; }
}

function storedPlanets(): number[] | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PLANETS_KEY) ?? "null");
    return Array.isArray(parsed) && parsed.every((id) => typeof id === "number") ? parsed : null;
  } catch { return null; }
}

/** "14:05" in the viewer's time zone, with the date in front when it is not today. */
function localTime(iso: string): string {
  const at = new Date(iso);
  const time = at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (at.toDateString() === new Date().toDateString()) return time;
  return `${at.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}, ${time}`;
}

function Freshness({ pricesAsOf, mounted }: { pricesAsOf: string | null; mounted: boolean }) {
  if (pricesAsOf === null) return <p className="yo-card-meta">No Jita prices yet</p>;
  // The server does not know the viewer's time zone, so the time waits for the browser.
  if (!mounted) return <p className="yo-card-meta">Jita prices</p>;
  return <p className="yo-card-meta">Jita prices as of <time className="yo-mono" dateTime={pricesAsOf}>{localTime(pricesAsOf)}</time></p>;
}

/**
 * The PI page's Market tab: every planetary product in five columns, with its Jita price. Selecting
 * one marks what goes into it and what it goes into, and opens its figures under the map. The price
 * mode and the planet toggles are remembered in the browser; like the tab in `Tabs`, they are read
 * after hydration, so the first client render matches the server's.
 */
export function PiMarket({ data }: { data: PiMarketData }) {
  const { products, planetTypes, pricesAsOf } = data;
  const [mounted, setMounted] = useState(false);
  const [mode, setMode] = useState<PiPriceMode>("sell");
  /** The planet types switched on; null = never touched, so all of them. */
  const [chosen, setChosen] = useState<number[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const selectedCell = useRef<HTMLButtonElement>(null);

  /** Focus inside the panel would be lost with it, so it goes back to the product's cell. */
  const close = () => {
    if (document.activeElement?.closest(".pi-panel")) selectedCell.current?.focus();
    setSelectedId(null);
  };

  useEffect(() => {
    setMode(storedMode() ?? "sell");
    setChosen(storedPlanets());
    setMounted(true);
  }, []);

  useEffect(() => {
    if (selectedId === null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId]);

  const enabled = useMemo(
    () => new Set(planetTypes.map((p) => p.typeId).filter((id) => chosen === null || chosen.includes(id))),
    [planetTypes, chosen],
  );
  const makeable = useMemo(() => producible(products, enabled), [products, enabled]);

  if (products.length === 0) {
    return (
      <div className="yo-card">
        <p className="page-sub">PI game data is still loading. It arrives a few minutes after an update; reload shortly.</p>
      </div>
    );
  }

  const pickMode = (next: PiPriceMode) => {
    setMode(next);
    store(MODE_KEY, next);
  };
  const togglePlanet = (id: number) => {
    const next = planetTypes.map((p) => p.typeId).filter((other) => (other === id ? !enabled.has(id) : enabled.has(other)));
    setChosen(next);
    store(PLANETS_KEY, JSON.stringify(next));
  };

  const selected = products.find((p) => p.typeId === selectedId);
  const inputs = selected ? inputsOf(products, selected.typeId) : [];
  const outputs = selected ? usedIn(products, selected.typeId) : [];
  const relationOf = (id: number) => (inputs.includes(id) ? "input" : outputs.includes(id) ? "output" : undefined);

  return (
    <>
      <div className="pi-controls">
        <div className="yo-tabs" role="radiogroup" aria-label="Price">
          {MODES.map((m) => (
            <label key={m.id} className="yo-tab pi-mode" data-active={mode === m.id || undefined}>
              <input type="radio" name="pi-price-mode" value={m.id} checked={mode === m.id} onChange={() => pickMode(m.id)} />
              {m.label}
            </label>
          ))}
        </div>
        <div className="pi-planets" role="group" aria-label="Planet types">
          {planetTypes.map((p) => (
            <button key={p.typeId} type="button" className="yo-btn pi-planet" aria-pressed={enabled.has(p.typeId)} onClick={() => togglePlanet(p.typeId)}>
              {p.name}
            </button>
          ))}
        </div>
        <Freshness pricesAsOf={pricesAsOf} mounted={mounted} />
      </div>

      <section className="yo-card pi-map" aria-label="Products">
        <div className="pi-grid">
          {PI_TIER_LABELS.map((label, tier) => (
            <div key={label} className="pi-col">
              <h2 className="yo-label">{label}</h2>
              {products.filter((p) => p.tier === tier).map((p) => {
                const relation = relationOf(p.typeId);
                const isSelected = p.typeId === selectedId;
                return (
                  <button
                    key={p.typeId} ref={isSelected ? selectedCell : undefined} type="button" className="pi-cell" aria-pressed={isSelected}
                    data-selected={isSelected || undefined} data-relation={relation} data-dim={!makeable.has(p.typeId) || undefined}
                    onClick={() => setSelectedId(isSelected ? null : p.typeId)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`https://images.evetech.net/types/${p.typeId}/icon?size=32`} alt="" className="yo-tile pi-icon" loading="lazy" />
                    <span className="pi-name">{p.name}</span>
                    {relation === undefined ? null : <span className="yo-tag">{relation === "input" ? "In" : "Out"}</span>}
                    <span className="pi-price">{piCellPrice(priceFor(p.price, mode))}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </section>

      {selected === undefined ? null : (
        <PiPanel
          product={selected} products={products} planetTypes={planetTypes}
          onSelect={setSelectedId} onClose={close}
        />
      )}
    </>
  );
}
