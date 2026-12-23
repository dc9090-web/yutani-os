import { useCallback, useRef, useState } from "react";
import type { ObservationWrite } from "../../lib/pi/planner/observations.js";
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

/** A save that did not go through: which planet's, and why. */
export interface FailedSave { planetId: number; reason: string }

/**
 * The owner's readings, replaced by the full set each successful save answers with. Saves go out one at
 * a time: an answer that came late would otherwise bring back what a newer one has replaced. The last
 * failure is kept until a save succeeds or it is dismissed, because its row may no longer be shown.
 */
export function useObservations(initial: PiObservations): {
  observations: PiObservations;
  save: SaveObservation;
  failed: FailedSave | null;
  dismiss: () => void;
} {
  const [observations, setObservations] = useState(initial);
  const [failed, setFailed] = useState<FailedSave | null>(null);
  const last = useRef<Promise<unknown>>(Promise.resolve());

  const save = useCallback<SaveObservation>((write) => {
    const saving = last.current.then(async () => {
      const result = await put(write);
      if ("reason" in result) {
        console.error("[pi] could not save a reading", result.reason);
        setFailed({ planetId: write.planetId, reason: result.reason });
        return result.reason;
      }
      setObservations(result.stored);
      setFailed(null);
      return null;
    });
    last.current = saving;
    return saving;
  }, []);

  return { observations, save, failed, dismiss: () => setFailed(null) };
}
