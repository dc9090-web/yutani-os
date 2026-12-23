"use client";
import { useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import { parseObservationWrite, rateAtReference, type ObservationWrite } from "../../lib/pi/planner/observations.js";
import { LOWSEC_NPC_TAX, RATE_REFERENCE_DAYS } from "../../lib/pi/planner/rules.js";
import type { PiObservations, PiSystemPlanet, PlanetObservation, ResourceObservation } from "../../lib/pi/types.js";
import { grouped } from "../../lib/view/format.js";
import type { SaveObservation } from "./use-observations.js";
import { nameOf } from "./words.js";

const percentText = (fraction: number): string => String(Number((fraction * 100).toFixed(6)));

/**
 * One row's saves. A draft that is already on its way is not sent again (Enter, then the blur that
 * follows), and only the newest one's outcome is shown.
 */
function useSaving(onSave: SaveObservation) {
  const [pending, setPending] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef<unknown>(null);

  const send = async (write: ObservationWrite, draft: unknown, onSaved?: () => void) => {
    if (sending.current === draft) return;
    sending.current = draft;
    setPending((n) => n + 1);
    setError(null);
    const reason = await onSave(write);
    setPending((n) => n - 1);
    if (sending.current === draft) {
      sending.current = null;
      setError(reason);
    }
    if (reason === null) onSaved?.();
  };
  return { busy: pending > 0, error, send };
}

function SaveError({ reason }: { reason: string | null }) {
  return reason === null ? null : <p role="alert" className="pi-reading-note yo-bad">Could not save: {reason}</p>;
}

/** The planet's customs office: its tax, or that it is an NPC one with a fixed tax. */
function Office({ planetId, name, stored, onSave }: {
  planetId: number;
  name: string;
  stored: PlanetObservation | undefined;
  onSave: SaveObservation;
}) {
  const id = useId();
  /** What is being typed; null while the field just shows what is stored. */
  const [draft, setDraft] = useState<string | null>(null);
  /** The tick on its way to the server. */
  const [ticked, setTicked] = useState<boolean | null>(null);
  const { busy, error, send } = useSaving(onSave);

  const npc = ticked ?? stored?.npcOffice ?? false;
  const kept = stored === undefined ? "" : percentText(stored.customsTax);
  const text = npc ? percentText(LOWSEC_NPC_TAX) : draft ?? kept;

  /** The write this text asks for, or null when it is not a tax. */
  const writeOf = (typed: string): ObservationWrite | null =>
    parseObservationWrite({
      kind: "planet", planetId,
      value: typed.trim() === "" ? null : { customsTax: Number(typed) / 100, npcOffice: false },
    });

  const commit = () => {
    if (draft === null || npc) return;
    const write = writeOf(draft);
    if (write?.kind !== "planet") return;
    if (write.value === null ? stored === undefined : write.value.customsTax === stored?.customsTax) setDraft(null);
    else void send(write, draft, () => setDraft((now) => (now === draft ? null : now)));
  };
  const tick = async (npcOffice: boolean) => {
    setDraft(null);
    setTicked(npcOffice);
    // Unticked, nothing is known of the player's rate: the planet goes back to the assumed one.
    await send({ kind: "planet", planetId, value: npcOffice ? { customsTax: LOWSEC_NPC_TAX, npcOffice } : null }, npcOffice);
    setTicked(null);
  };

  return (
    <div role="group" aria-label={`Customs office, ${name}`} aria-busy={busy || undefined} className="pi-office">
      <div className="pi-field">
        <label htmlFor={id} className="yo-label">Customs tax</label>
        <span className="pi-field-value">
          <input
            id={id} type="text" inputMode="decimal" autoComplete="off" className="yo-input" aria-describedby={`${id}-unit`}
            aria-invalid={(!npc && draft !== null && writeOf(draft) === null) || undefined}
            disabled={npc} value={text} onChange={(e) => setDraft(e.target.value)}
            onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
          />
          <span id={`${id}-unit`} className="yo-card-meta">%</span>
        </span>
      </div>
      <label className="pi-character">
        <input type="checkbox" checked={npc} onChange={(e) => void tick(e.target.checked)} />
        NPC office
      </label>
      <SaveError reason={error} />
    </div>
  );
}

const READING = [
  { key: "unitsPerHour", label: "Units per hour", other: { heads: 1, programHours: 1 } },
  { key: "heads", label: "Heads", other: { unitsPerHour: 1, programHours: 1 } },
  { key: "programHours", label: "Program, hours", other: { unitsPerHour: 1, heads: 1 } },
] as const;
type ReadingText = Record<(typeof READING)[number]["key"], string>;
const NO_READING: ReadingText = { unitsPerHour: "", heads: "", programHours: "" };

/** What the extractor window showed for one raw resource: three figures that only mean something together. */
function Reading({ planetId, typeId, resource, planet, stored, onSave }: {
  planetId: number;
  typeId: number;
  resource: string;
  planet: string;
  stored: ResourceObservation | undefined;
  onSave: SaveObservation;
}) {
  const [draft, setDraft] = useState<ReadingText | null>(null);
  /** Set once the row was left with fields still to fill in. */
  const [incomplete, setIncomplete] = useState(false);
  const { busy, error, send } = useSaving(onSave);

  const kept: ReadingText = stored === undefined ? NO_READING : {
    unitsPerHour: String(stored.unitsPerHour), heads: String(stored.heads), programHours: String(stored.programHours),
  };
  const text = draft ?? kept;
  const parse = (value: object | null) => parseObservationWrite({ kind: "resource", planetId, typeId, value });
  const isInvalid = ({ key, other }: (typeof READING)[number]) =>
    text[key].trim() !== "" && parse({ ...other, [key]: Number(text[key]) }) === null;

  const commit = () => {
    if (draft === null) return;
    const filled = READING.filter(({ key }) => draft[key].trim() !== "").length;
    const cleared = draft.unitsPerHour.trim() === "";
    setIncomplete(filled > 0 && filled < READING.length && !(cleared && stored));
    const saved = () => setDraft((now) => (now === draft ? null : now));
    if (cleared) {
      if (stored) void send({ kind: "resource", planetId, typeId, value: null }, draft, saved);
      else if (filled === 0) setDraft(null);
      return;
    }
    if (filled < READING.length) return;
    const write = parse({ unitsPerHour: Number(draft.unitsPerHour), heads: Number(draft.heads), programHours: Number(draft.programHours) });
    if (write?.kind !== "resource" || write.value === null) return;
    const { value } = write;
    if (stored && READING.every(({ key }) => value[key] === stored[key])) setDraft(null);
    else void send(write, draft, saved);
  };
  // Moving on to the next field of the row is not done yet: a new figure must not be saved with old heads.
  const onBlur = (e: FocusEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget)) commit(); };
  const onKeyDown = (e: KeyboardEvent) => { if (e.key === "Enter") commit(); };

  return (
    <div
      role="group" aria-label={`${resource}, ${planet}`} aria-busy={busy || undefined} className="pi-reading"
      onBlur={onBlur} onKeyDown={onKeyDown}
    >
      <span className="pi-reading-name">{resource}</span>
      {READING.map((f) => (
        <input
          key={f.key} type="text" inputMode="decimal" autoComplete="off" className="yo-input" aria-label={f.label}
          aria-invalid={isInvalid(f) || undefined} value={text[f.key]}
          onChange={(e) => { setIncomplete(false); setDraft({ ...text, [f.key]: e.target.value }); }}
        />
      ))}
      {stored === undefined ? null : (
        <p className="pi-reading-note">
          = <span className="yo-mono">{grouped(Math.round(rateAtReference(stored)))}</span> per head per hour at a {RATE_REFERENCE_DAYS}-day program
        </p>
      )}
      {incomplete ? <p className="pi-reading-note">Not saved yet: fill in all three</p> : null}
      <SaveError reason={error} />
    </div>
  );
}

/** What the owner reads in-game for one planet. Saved on leaving a row or on Enter, not per keystroke. */
export function ObservationFields({ planet, name, raws, index, observations, onSave }: {
  planet: PiSystemPlanet;
  /** "Tama IV". */
  name: string;
  /** The raw resources its type yields. */
  raws: number[];
  index: ProductIndex;
  observations: PiObservations;
  onSave: SaveObservation;
}) {
  return (
    <div className="pi-observations">
      <Office planetId={planet.id} name={name} stored={observations.planets.find((p) => p.planetId === planet.id)} onSave={onSave} />
      <div className="pi-readings">
        {/* The fields carry these words themselves. */}
        <div className="pi-reading pi-reading-head" aria-hidden="true">
          <span className="yo-label pi-reading-name">Extractor window</span>
          {READING.map(({ key, label }) => <span key={key} className="yo-label">{label}</span>)}
        </div>
        {raws.map((typeId) => (
          <Reading
            key={typeId} planetId={planet.id} typeId={typeId} resource={nameOf(index, typeId)} planet={name}
            stored={observations.resources.find((r) => r.planetId === planet.id && r.typeId === typeId)} onSave={onSave}
          />
        ))}
      </div>
    </div>
  );
}
