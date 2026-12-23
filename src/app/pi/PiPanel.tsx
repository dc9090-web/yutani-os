"use client";
import { Fragment, useEffect, useRef } from "react";
import { piUnits } from "../../lib/pi/format.js";
import { PI_TIER_LABELS } from "../../lib/pi/groups.js";
import { spreadPct, usedIn } from "../../lib/pi/relations.js";
import type { PiPlanetType, PiPrice, PiProduct, PiRecipe } from "../../lib/pi/types.js";
import { grouped, isk } from "../../lib/view/format.js";

const DASH = "—";
const iskOrDash = (value: number | null | undefined): string => (value == null ? DASH : isk(value));

function Figure({ label, value }: { label: string; value: string }) {
  return <div className="pi-figure"><dt className="yo-label">{label}</dt>{" "}<dd className="yo-figure">{value}</dd></div>;
}

/** "1.2M units for sale (48 orders)" — one side of the market. */
function side(volume: number | null, orders: number | null, what: string): string {
  const units = volume === null ? DASH : piUnits(volume);
  const count = orders === null ? DASH : grouped(orders);
  return `${units} units ${what} (${count} order${orders === 1 ? "" : "s"})`;
}

function onMarket(price: PiPrice | null): string {
  if (price === null) return DASH;
  return `${side(price.sellVolume, price.sellOrders, "for sale")} · ${side(price.buyVolume, price.buyOrders, "wanted")}`;
}

function perCycle({ cycleSeconds, outputQuantity }: PiRecipe): string {
  return `${outputQuantity} per ${cycleSeconds === 3600 ? "hour" : `${cycleSeconds / 60} min`}`;
}

/** Product names that select their product, comma-separated, each with its quantity if it has one. */
function ProductLinks({ items, products, onSelect }: {
  items: { typeId: number; quantity?: number }[];
  products: PiProduct[];
  onSelect: (typeId: number) => void;
}) {
  return items.map(({ typeId, quantity }, i) => (
    <Fragment key={typeId}>
      {i === 0 ? null : ", "}
      <button type="button" className="pi-link" onClick={() => onSelect(typeId)}>
        {products.find((p) => p.typeId === typeId)?.name ?? `Type ${typeId}`}
      </button>
      {quantity === undefined ? null : <>{" "}<span className="yo-mono">×{grouped(quantity)}</span></>}
    </Fragment>
  ));
}

/** From this width the stylesheet docks the panel to the window's lower edge (`.pi-panel`). */
const DOCKED = "(min-width: 900px)";

/** The selected product's figures, recipe and uses, under the map. */
export function PiPanel({ product, products, planetTypes, onSelect, onClose }: {
  product: PiProduct;
  products: PiProduct[];
  planetTypes: PiPlanetType[];
  onSelect: (typeId: number) => void;
  onClose: () => void;
}) {
  const { price, recipe } = product;
  const spread = spreadPct(price);
  const uses = usedIn(products, product.typeId).map((typeId) => ({ typeId }));
  const planets = planetTypes.filter((p) => product.planetTypeIds.includes(p.typeId)).map((p) => p.name);

  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const pickedHere = useRef(false);
  const pick = (typeId: number) => {
    pickedHere.current = true;
    onSelect(typeId);
  };
  useEffect(() => {
    // The clicked name is gone with the old product, and keyboard focus would go with it.
    if (pickedHere.current) heading.current?.focus({ preventScroll: true });
    pickedHere.current = false;
    if (!window.matchMedia(DOCKED).matches) panel.current?.scrollIntoView?.({ block: "nearest" });
  }, [product.typeId]);

  return (
    <section ref={panel} className="yo-card pi-panel" aria-labelledby="pi-panel-title">
      <div className="yo-card-head pi-panel-head">
        <h2 ref={heading} tabIndex={-1} id="pi-panel-title" className="yo-card-title">{`${product.name} — ${PI_TIER_LABELS[product.tier]}`}</h2>
        <button type="button" className="yo-btn pi-close" aria-label="Close panel" onClick={onClose}>Close</button>
      </div>
      <dl className="pi-figures">
        <Figure label="Sell" value={iskOrDash(price?.sell)} />
        <Figure label="Buy" value={iskOrDash(price?.buy)} />
        <Figure label="Spread" value={spread === null ? DASH : `${spread.toFixed(1)}%`} />
        <Figure label="5% sell" value={iskOrDash(price?.sellPercentile)} />
        <Figure label="5% buy" value={iskOrDash(price?.buyPercentile)} />
      </dl>
      <div className="pi-facts">
        <p>On market: <span className="yo-mono">{onMarket(price)}</span></p>
        {recipe === null ? (
          <p>Found on: {planets.length === 0 ? DASH : planets.join(", ")}</p>
        ) : (
          <p>
            Made from: <ProductLinks items={recipe.inputs} products={products} onSelect={pick} />
            {" → "}<span className="yo-mono">{perCycle(recipe)}</span>
          </p>
        )}
        <p>
          Used in: {uses.length === 0 ? "nothing — a final product" : <ProductLinks items={uses} products={products} onSelect={pick} />}
        </p>
      </div>
      <div className="pi-foot">
        <span className="yo-mono">{product.volume === null ? DASH : grouped(product.volume)} m³ per unit</span>
        <a className="pi-link" href={`https://market.fuzzwork.co.uk/type/${product.typeId}/`} target="_blank" rel="noreferrer">Fuzzwork ↗</a>
      </div>
    </section>
  );
}
