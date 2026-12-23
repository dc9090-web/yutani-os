import { useCallback, useRef, useState } from "react";
import { withColonyReadings, type ObservationWrite } from "../../lib/pi/planner/observations.js";
import type { PiObservations } from "../../lib/pi/types.js";

/** Stores one reading. Resolves to why it could not be stored, or to null when it was. */
export type SaveObservation = (write: ObservationWrite) => Promise<string | null>;

async function put(write: ObservationWrite): Promise<{ stored: PiObservations } | { reason: string }> {
  let res: Response;
  try {
    res = await fetch("/api/pi/observations", {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(write),
    });
  } catch {
    return { reason: "the server could not be reached" };
  }
  // Without a session the request ends up at the login page.
  if (res.redirected) return { reason: "you are signed out. Reload the page to sign in" };
  const body = (await res.json().catch(() => null)) as (PiObservations & { error?: string }) | null;
  if (res.ok && body !== null) return { stored: body };
  return { reason: body?.error ?? `the server answered ${res.status}` };
}

/** One row of the fields: a planet's customs office, or one raw resource on it (`typeId`). */
export function rowKey(planetId: number, typeId: number | null): string {
  return typeId === null ? `planet:${planetId}` : `resource:${planetId}:${typeId}`;
}

/** A save that did not go through: which row's, and why. */
export interface FailedSave { row: string; planetId: number; typeId: number | null; reason: string }

/**
 * The owner's readings, replaced by the full set each successful save answers with, and the colonies' own,
 * which stay. Saves go out one at
 * a time: an answer that came late would otherwise bring back what a newer one has replaced. A failure
 * is kept, because its row may no longer be shown, until that row is saved or `forget` is called for it:
 * its edit was taken back, or the owner dismissed the message.
 */
export function useObservations(initial: PiObservations): {
  observations: PiObservations;
  save: SaveObservation;
  /** At most one a row, oldest first. */
  failed: FailedSave[];
  forget: (row: string) => void;
} {
  const [observations, setObservations] = useState(initial);
  const [failed, setFailed] = useState<FailedSave[]>([]);
  const last = useRef<Promise<unknown>>(Promise.resolve());

  const forget = useCallback((row: string) => {
    setFailed((all) => (all.some((f) => f.row === row) ? all.filter((f) => f.row !== row) : all));
  }, []);

  const save = useCallback<SaveObservation>((write) => {
    const typeId = write.kind === "resource" ? write.typeId : null;
    const row = rowKey(write.planetId, typeId);
    const saving = last.current.then(async () => {
      const result = await put(write);
      if ("reason" in result) {
        console.error("[pi] could not save a reading", result.reason);
        const { reason } = result;
        setFailed((all) => [...all.filter((f) => f.row !== row), { row, planetId: write.planetId, typeId, reason }]);
        return reason;
      }
      // The answer holds only what was typed.
      setObservations((now) => withColonyReadings(result.stored, now.resources.filter((r) => r.colony !== undefined)));
      forget(row);
      return null;
    });
    last.current = saving;
    return saving;
  }, [forget]);

  return { observations, save, failed, forget };
}
