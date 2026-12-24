"use client";
import { Fragment, useEffect, useRef } from "react";
import { PI_TIER_LABELS } from "../../lib/pi/groups.js";
import { iskOrDash, onMarketText, perCycleText, spreadText } from "../../lib/pi/market-words.js";
import { usedIn } from "../../lib/pi/relations.js";
import type { PiPlanetType, PiProduct } from "../../lib/pi/types.js";
import { grouped } from "../../lib/view/format.js";
import { PanelShell } from "./PanelShell.js";

const DASH = "—";

function Figure({ label, value }: { label: string; value: string }) {
  return <div className="pi-figure"><dt className="yo-label">{label}</dt>{" "}<dd className="yo-figure">{value}</dd></div>;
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

/** The selected product's figures, recipe and uses, under the map. */
export function PiPanel({ product, products, planetTypes, onSelect, onClose }: {
  product: PiProduct;
  products: PiProduct[];
  planetTypes: PiPlanetType[];
  onSelect: (typeId: number) => void;
  onClose: () => void;
}) {
  const { price, recipe } = product;
  const uses = usedIn(products, product.typeId).map((typeId) => ({ typeId }));
  const planets = planetTypes.filter((p) => product.planetTypeIds.includes(p.typeId)).map((p) => p.name);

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
  }, [product.typeId]);

  return (
    <PanelShell title={`${product.name} — ${PI_TIER_LABELS[product.tier]}`} subject={product.typeId} heading={heading} onClose={onClose}>
      <dl className="pi-figures">
        <Figure label="Sell" value={iskOrDash(price?.sell)} />
        <Figure label="Buy" value={iskOrDash(price?.buy)} />
        <Figure label="Spread" value={spreadText(price)} />
        <Figure label="5% sell" value={iskOrDash(price?.sellPercentile)} />
        <Figure label="5% buy" value={iskOrDash(price?.buyPercentile)} />
      </dl>
      <div className="pi-facts">
        <p>On market: <span className="yo-mono">{onMarketText(price)}</span></p>
        {recipe === null ? (
          <p>Found on: {planets.length === 0 ? DASH : planets.join(", ")}</p>
        ) : (
          <p>
            Made from: <ProductLinks items={recipe.inputs} products={products} onSelect={pick} />
            {" → "}<span className="yo-mono">{perCycleText(recipe)}</span>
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
    </PanelShell>
  );
}
