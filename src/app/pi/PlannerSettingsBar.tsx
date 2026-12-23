"use client";
import { Fragment, useId, useState } from "react";
import { piPercent } from "../../lib/pi/format.js";
import { PI_TIER_LABELS } from "../../lib/pi/groups.js";
import { brokerFee, highsecRate, salesTax } from "../../lib/pi/planner/fees.js";
import { BUILDING, LINK_RESERVE, RATE_REFERENCE_DAYS, TAX_BASE } from "../../lib/pi/planner/rules.js";
import { parseSettings, type PlannerSettings } from "../../lib/pi/planner/settings.js";
import { ownerOf, sellerOf } from "../../lib/pi/planner/view.js";
import type { PlannerCharacter } from "../../lib/pi/types.js";
import { grouped } from "../../lib/view/format.js";

const SELLING: { id: PlannerSettings["selling"]; label: string }[] = [
  { id: "instant", label: "Instant" }, { id: "orders", label: "Orders" },
];

type NumberKey = "resetDays" | "lowsecRate" | "lowsecTax" | "highsecOwnerTax";

/**
 * One number of the settings. What is typed is applied as soon as it is valid; until then the last valid
 * setting stays in force and the field is marked. `percent` shows the fraction as a percentage.
 */
function NumberField({ name, label, unit, assumed, percent, settings, onChange }: {
  name: NumberKey;
  label: string;
  unit: string;
  assumed?: boolean;
  percent?: boolean;
  settings: PlannerSettings;
  onChange: (next: PlannerSettings) => void;
}) {
  const id = useId();
  /** What is being typed; null while the field just shows the setting. */
  const [draft, setDraft] = useState<string | null>(null);
  const scale = percent ? 100 : 1;

  /** The settings with this text applied, or null when it is not a value they accept. */
  const applied = (text: string): PlannerSettings | null => {
    if (text.trim() === "") return null;
    const value = Number(text) / scale;
    const next = parseSettings({ ...settings, [name]: value });
    return next[name] === value ? next : null;
  };
  const type = (text: string) => {
    setDraft(text);
    const next = applied(text);
    if (next) onChange(next);
  };
  const invalid = draft !== null && applied(draft) === null;

  return (
    <div className="pi-field">
      <label htmlFor={id} className="yo-label">{label}{assumed ? <>{" "}<span className="yo-tag">assumed</span></> : null}</label>
      <span className="pi-field-value">
        <input
          id={id} type="number" step="any" inputMode="decimal" className="yo-input" aria-describedby={`${id}-unit`} aria-invalid={invalid || undefined}
          value={draft ?? String(Number((settings[name] * scale).toFixed(6)))}
          onChange={(e) => type(e.target.value)} onBlur={() => { if (!invalid) setDraft(null); }}
        />
        <span id={`${id}-unit`} className="yo-card-meta">{unit}</span>
      </span>
    </div>
  );
}

/** "4 characters · 21 planets · seller … · command centre level 5 · high-sec customs 15% for …". */
function Summary({ settings, selected }: { settings: PlannerSettings; selected: PlannerCharacter[] }) {
  const seller = sellerOf(selected, settings);
  const owner = ownerOf(selected);
  if (seller === null || owner === null) return null;
  const planets = selected.reduce((sum, c) => sum + c.planets, 0);
  return (
    <p className="yo-card-meta pi-summary">
      {`${selected.length} character${selected.length === 1 ? "" : "s"} · ${planets} planet${planets === 1 ? "" : "s"}`}
      {` · seller ${seller.name} (sales tax ${piPercent(salesTax(seller.accounting))}, broker ${piPercent(brokerFee(seller.brokerRelations))})`}
      {` · command centre level ${owner.ccLevel}`}
      {` · high-sec customs ${piPercent(highsecRate(owner.customsCodeExpertise, settings.highsecOwnerTax))} for ${owner.name}`}
    </p>
  );
}

/** What holds for every figure whatever the settings are. */
function Notes() {
  const { power, powerPerBuilding, cpu, cpuPerBuilding } = LINK_RESERVE;
  const taxBases = PI_TIER_LABELS.map((label, tier) => `${label.toLowerCase()} ${grouped(TAX_BASE[tier]!)}`).join(", ");
  return (
    <div className="pi-field">
      <span className="yo-label" aria-hidden="true">What every figure assumes</span>
      <ul className="pi-notes" aria-label="What every figure assumes">
        <li>
          Prices are the 5% prices across all of The Forge, not Jita 4-4 alone. Instant buys at the sell price and sells at the
          buy price; Orders buys at the buy price and sells at the sell price.
        </li>
        <li>
          Customs tax is charged on a fixed value per unit: {taxBases} ISK. Exporting costs that value × the customs rate,
          importing half as much.
        </li>
        <li>
          With Instant, fees are the sales tax on what is sold. With Orders, they are the sales tax and broker fee on what is
          sold, plus the broker fee on what is bought.
        </li>
        <li>
          Each planet keeps back {power} MW plus {powerPerBuilding} MW per building, and {cpu} tf plus {cpuPerBuilding} tf per
          building, for links. The real need depends on your layout.
        </li>
        <li>
          The extraction rate is the average over a {RATE_REFERENCE_DAYS}-day program. For any other reset it is scaled by an
          approximate decay curve.
        </li>
        <li>
          An extraction planet is given one launchpad ({grouped(BUILDING.launchpad.capacity!)} m³). The model does not check that one
          reset&apos;s output fits in it; the setup&apos;s panel warns when it does not. A factory&apos;s storage facilities are filled
          from the launchpad by hand.
        </li>
      </ul>
    </div>
  );
}

/** The planner's settings and, under them, what they come to. */
export function PlannerSettingsBar({ settings, characters, selected, onChange, onReset }: {
  settings: PlannerSettings;
  characters: PlannerCharacter[];
  selected: PlannerCharacter[];
  onChange: (next: PlannerSettings) => void;
  onReset: () => void;
}) {
  const sellerId = useId();
  /** Counts resets: new fields drop whatever was half typed in the old ones. */
  const [resets, setResets] = useState(0);
  const cheapest = sellerOf(selected, { ...settings, sellerId: null });
  const toggle = (id: number) => {
    const ids = characters.filter((c) => (c.id === id) !== selected.includes(c)).map((c) => c.id);
    onChange({ ...settings, characterIds: ids });
  };
  const field = { settings, onChange };

  return (
    <section className="yo-card pi-settings" aria-label="Planner settings">
      <Fragment key={resets}>
        <div className="pi-fields">
          <NumberField {...field} name="resetDays" label="Reset every" unit="days" />
          <div className="pi-field">
            <span className="yo-label" aria-hidden="true">Selling</span>
            <div className="yo-tabs" role="radiogroup" aria-label="Selling">
              {SELLING.map((s) => (
                <label key={s.id} className="yo-tab pi-mode" data-active={settings.selling === s.id || undefined}>
                  <input
                    type="radio" name="pi-selling" value={s.id} checked={settings.selling === s.id}
                    onChange={() => onChange({ ...settings, selling: s.id })}
                  />
                  {s.label}
                </label>
              ))}
            </div>
          </div>
          <div className="pi-field">
            <label htmlFor={sellerId} className="yo-label">Seller</label>
            <select
              id={sellerId} className="yo-input" value={selected.some((c) => c.id === settings.sellerId) ? String(settings.sellerId) : ""}
              onChange={(e) => onChange({ ...settings, sellerId: e.target.value === "" ? null : Number(e.target.value) })}
            >
              <option value="">{cheapest === null ? "Lowest fees" : `Lowest fees (${cheapest.name})`}</option>
              {selected.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        </div>
        <div className="pi-fields">
          <NumberField {...field} name="lowsecRate" label="Low-sec extraction rate" unit={`per head per hour at a ${RATE_REFERENCE_DAYS}-day program`} assumed />
          <NumberField {...field} name="lowsecTax" label="Low-sec customs tax" unit="%" assumed percent />
          <NumberField {...field} name="highsecOwnerTax" label="High-sec owner tax" unit="%" assumed percent />
        </div>
      </Fragment>
      <div className="pi-field">
        <span className="yo-label" aria-hidden="true">Characters</span>
        <div className="pi-characters" role="group" aria-label="Characters">
          {characters.length === 0 ? <p className="yo-empty">No characters added yet.</p> : characters.map((c) => (
            <label key={c.id} className="pi-character">
              <input type="checkbox" checked={selected.includes(c)} onChange={() => toggle(c.id)} />
              <span>{c.name}</span>{" "}
              <span className="yo-card-meta">{`${c.planets} planet${c.planets === 1 ? "" : "s"} · command centre ${c.ccLevel}`}</span>
            </label>
          ))}
        </div>
      </div>
      <Notes />
      <div className="pi-settings-foot">
        <Summary settings={settings} selected={selected} />
        <button type="button" className="yo-btn" onClick={() => { setResets(resets + 1); onReset(); }}>Reset to defaults</button>
      </div>
    </section>
  );
}
