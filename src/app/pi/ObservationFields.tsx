"use client";
import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import { parseObservationWrite, rateAtReference, type ObservationWrite } from "../../lib/pi/planner/observations.js";
import { LOWSEC_NPC_TAX, MAX_HEADS_PER_ECU, MAX_PROGRAM_HOURS, MIN_PROGRAM_HOURS, RATE_REFERENCE_DAYS } from "../../lib/pi/planner/rules.js";
import type { PiObservations, PiSystemPlanet, PlanetObservation, ResourceObservation } from "../../lib/pi/types.js";
import { grouped } from "../../lib/view/format.js";
import { rowKey, type SaveObservation } from "./use-observations.js";
import { nameOf } from "../../lib/pi/planner/words.js";

const percentText = (fraction: number): string => String(Number((fraction * 100).toFixed(6)));

/** What was typed as a number, thousands separators and all: "12,345" and "12 345" are 12345. NaN for
 *  anything else, "1,5" and "0,075" included: that comma is a decimal one. */
const numberFrom = (text: string): number =>
  Number(/^[1-9]\d{0,2}(?:([,\s])\d{3})(?:\1\d{3})*(?:\.\d+)?$/.test(text.trim()) ? text.replace(/[,\s]/g, "") : text);

/**
 * Whether the focus has really left this row or field. It has not when it only moved on to the row's next
 * field, nor when the whole window lost it, as on a look at the game: the field then stays the active one.
 */
const isLeft = ({ currentTarget, relatedTarget }: FocusEvent<HTMLElement>): boolean =>
  !currentTarget.contains(relatedTarget) && !currentTarget.contains(document.activeElement);

/** Tells whether one row holds something not stored yet. */
type OnUnsaved = (row: string, unsaved: boolean) => void;
function useUnsaved(onUnsaved: OnUnsaved, row: string, unsaved: boolean) {
  useEffect(() => { onUnsaved(row, unsaved); }, [onUnsaved, row, unsaved]);
}

/** Tells that a row's failed save no longer matters, by its `rowKey`. */
type OnForget = (row: string) => void;

/**
 * One row's saves. A draft that is already on its way is not sent again (Enter, then the blur that
 * follows), and only the newest one's outcome is shown. `forget` is for a draft that was taken back: its
 * failure goes, here and wherever else it is shown.
 */
function useSaving(onSave: SaveObservation, onForget: OnForget, row: string) {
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
  return { busy: pending > 0, error, send, forget: () => { setError(null); onForget(row); } };
}

function SaveError({ reason }: { reason: string | null }) {
  return reason === null ? null : <p role="alert" className="pi-reading-note yo-bad">Could not save: {reason}</p>;
}

/** Why a field is marked. */
function Invalid({ id, children }: { id: string; children: string }) {
  return <p id={id} className="pi-reading-note yo-bad">{children}</p>;
}

/** The planet's customs office: its tax, or that it is an NPC one with a fixed tax. */
function Office({ planetId, name, stored, onSave, onUnsaved, onForget }: {
  planetId: number;
  name: string;
  stored: PlanetObservation | undefined;
  onSave: SaveObservation;
  onUnsaved: OnUnsaved;
  onForget: OnForget;
}) {
  const id = useId();
  /** What is being typed; null while the field just shows what is stored. */
  const [draft, setDraft] = useState<string | null>(null);
  /** The tick on its way to the server. */
  const [ticked, setTicked] = useState<boolean | null>(null);
  const { busy, error, send, forget } = useSaving(onSave, onForget, rowKey(planetId, null));
  useUnsaved(onUnsaved, "office", draft !== null || ticked !== null);

  const npc = ticked ?? stored?.npcOffice ?? false;
  const kept = stored === undefined ? "" : percentText(stored.customsTax);
  const text = npc ? percentText(LOWSEC_NPC_TAX) : draft ?? kept;

  /** The write this text asks for, or null when it is not a tax. */
  const writeOf = (typed: string): ObservationWrite | null =>
    parseObservationWrite({
      kind: "planet", planetId,
      value: typed.trim() === "" ? null : { customsTax: numberFrom(typed) / 100, npcOffice: false },
    });

  const invalid = !npc && draft !== null && writeOf(draft) === null;

  const commit = () => {
    if (draft === null || npc) return;
    const write = writeOf(draft);
    if (write?.kind !== "planet") return;
    const same = write.value === null ? stored === undefined : write.value.customsTax === stored?.customsTax;
    // While a save is under way `stored` is about to change, so only the server can tell.
    if (same && !busy) {
      setDraft(null);
      forget();
    } else void send(write, draft, () => setDraft((now) => (now === draft ? null : now)));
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
            id={id} type="text" inputMode="decimal" autoComplete="off" className="yo-input" aria-describedby={invalid ? `${id}-unit ${id}-invalid` : `${id}-unit`}
            aria-invalid={invalid || undefined}
            disabled={npc} value={text} onChange={(e) => setDraft(e.target.value)}
            onBlur={(e) => { if (isLeft(e)) commit(); }} onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
          />
          <span id={`${id}-unit`} className="yo-card-meta">%</span>
        </span>
      </div>
      <label className="pi-character">
        <input type="checkbox" checked={npc} onChange={(e) => void tick(e.target.checked)} />
        NPC office
      </label>
      {invalid ? <Invalid id={`${id}-invalid`}>Customs tax must be 0–100%</Invalid> : null}
      <SaveError reason={error} />
    </div>
  );
}

/** `range`: what the field takes. `other`: valid values for the rest of the row, to judge one field alone. */
const READING = [
  { key: "unitsPerHour", label: "Units per hour", range: "Units per hour must be a number above 0", other: { heads: 1, programHours: 1 } },
  { key: "heads", label: "Heads", range: `Heads must be a whole number, 1–${MAX_HEADS_PER_ECU}`, other: { unitsPerHour: 1, programHours: 1 } },
  {
    key: "programHours", label: "Program, hours", range: `Program must be ${MIN_PROGRAM_HOURS}–${MAX_PROGRAM_HOURS} hours`,
    other: { unitsPerHour: 1, heads: 1 },
  },
] as const;
type ReadingText = Record<(typeof READING)[number]["key"], string>;
const NO_READING: ReadingText = { unitsPerHour: "", heads: "", programHours: "" };

/** What the extractor window showed for one raw resource: three figures that only mean something together. */
function Reading({ planetId, typeId, resource, planet, stored, onSave, onUnsaved, onForget }: {
  planetId: number;
  typeId: number;
  resource: string;
  planet: string;
  stored: ResourceObservation | undefined;
  onSave: SaveObservation;
  onUnsaved: OnUnsaved;
  onForget: OnForget;
}) {
  const id = useId();
  const [draft, setDraft] = useState<ReadingText | null>(null);
  /** Set once the row was left with fields still to fill in. */
  const [incomplete, setIncomplete] = useState(false);
  const { busy, error, send, forget } = useSaving(onSave, onForget, rowKey(planetId, typeId));
  useUnsaved(onUnsaved, String(typeId), draft !== null);

  const kept: ReadingText = stored === undefined ? NO_READING : {
    unitsPerHour: String(stored.unitsPerHour), heads: String(stored.heads), programHours: String(stored.programHours),
  };
  const text = draft ?? kept;
  const parse = (value: object | null) => parseObservationWrite({ kind: "resource", planetId, typeId, value });
  const isInvalid = ({ key, other }: (typeof READING)[number]) =>
    text[key].trim() !== "" && parse({ ...other, [key]: numberFrom(text[key]) }) === null;

  const drop = () => { setDraft(null); forget(); };

  const commit = () => {
    if (draft === null) return;
    // While a save is under way `stored` is about to change, so only the server can tell what is new.
    const clears = stored !== undefined || busy;
    const filled = READING.filter(({ key }) => draft[key].trim() !== "").length;
    const cleared = draft.unitsPerHour.trim() === "";
    setIncomplete(filled > 0 && filled < READING.length && !(cleared && clears));
    const saved = () => setDraft((now) => (now === draft ? null : now));
    if (cleared) {
      if (clears) void send({ kind: "resource", planetId, typeId, value: null }, draft, saved);
      else if (filled === 0) drop();
      return;
    }
    if (filled < READING.length) return;
    const write = parse({ unitsPerHour: numberFrom(draft.unitsPerHour), heads: numberFrom(draft.heads), programHours: numberFrom(draft.programHours) });
    if (write?.kind !== "resource" || write.value === null) return;
    const { value } = write;
    if (stored && !busy && READING.every(({ key }) => value[key] === stored[key])) drop();
    else void send(write, draft, saved);
  };
  // Only once the row is left: a new figure must not be saved with old heads.
  const onBlur = (e: FocusEvent<HTMLElement>) => { if (isLeft(e)) commit(); };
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
          aria-invalid={isInvalid(f) || undefined} aria-describedby={isInvalid(f) ? `${id}-${f.key}` : undefined} value={text[f.key]}
          onChange={(e) => { setIncomplete(false); setDraft({ ...text, [f.key]: e.target.value }); }}
        />
      ))}
      {stored === undefined ? null : (
        <p className="pi-reading-note">
          = <span className="yo-mono">{grouped(Math.round(rateAtReference(stored)))}</span> per head per hour at a {RATE_REFERENCE_DAYS}-day program
        </p>
      )}
      {READING.filter(isInvalid).map((f) => <Invalid key={f.key} id={`${id}-${f.key}`}>{f.range}</Invalid>)}
      {incomplete ? <p className="pi-reading-note">Not saved yet: fill in all three</p> : null}
      <SaveError reason={error} />
    </div>
  );
}

/** What a colony measured for one raw resource. It wins over a typed reading, so there is nothing to type. */
function ColonyReading({ resource, planet, reading, characterName }: {
  resource: string;
  planet: string;
  reading: ResourceObservation;
  characterName: string;
}) {
  return (
    <div role="group" aria-label={`${resource}, ${planet}`} className="pi-reading">
      <span className="pi-reading-name">{resource}</span>
      <p className="pi-reading-note">
        <span className="yo-mono">{grouped(Math.round(rateAtReference(reading)))}</span>
        {` per head per hour at ${RATE_REFERENCE_DAYS} days · from ${characterName}'s colony`}
      </p>
    </div>
  );
}

/** What the owner reads in-game for one planet. Saved on leaving a row or on Enter, not per keystroke. */
export function ObservationFields({ planet, name, raws, index, observations, onSave, onUnsaved, onForget }: {
  planet: PiSystemPlanet;
  /** "Tama IV". */
  name: string;
  /** The raw resources its type yields. */
  raws: number[];
  index: ProductIndex;
  observations: PiObservations;
  onSave: SaveObservation;
  /** Must keep its identity between renders. */
  onUnsaved: OnUnsaved;
  onForget: OnForget;
}) {
  return (
    <div className="pi-observations">
      <Office
        planetId={planet.id} name={name} stored={observations.planets.find((p) => p.planetId === planet.id)}
        onSave={onSave} onUnsaved={onUnsaved} onForget={onForget}
      />
      <div className="pi-readings">
        {/* The fields carry these words themselves. */}
        <div className="pi-reading pi-reading-head" aria-hidden="true">
          <span className="yo-label pi-reading-name">Extractor window</span>
          {READING.map(({ key, label }) => <span key={key} className="yo-label">{label}</span>)}
        </div>
        {raws.map((typeId) => {
          const stored = observations.resources.find((r) => r.planetId === planet.id && r.typeId === typeId);
          const resource = nameOf(index, typeId);
          return stored?.colony ? (
            <ColonyReading key={typeId} resource={resource} planet={name} reading={stored} characterName={stored.colony.characterName} />
          ) : (
            <Reading
              key={typeId} planetId={planet.id} typeId={typeId} resource={resource} planet={name} stored={stored}
              onSave={onSave} onUnsaved={onUnsaved} onForget={onForget}
            />
          );
        })}
      </div>
    </div>
  );
}
