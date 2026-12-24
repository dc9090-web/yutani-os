import { useEffect, useState, useSyncExternalStore } from "react";
import { DEFAULT_SETTINGS, parseSettings, type PlannerSettings } from "../../lib/pi/planner/settings.js";
import { forget, storedJson } from "./storage.js";

/** Where the settings were kept before the server had them. */
const SETTINGS_KEY = "pi.planner";

// The queue of saves and the last edit outlive the component: leaving the page and coming back must
// neither send two saves side by side nor show the settings as they were before.

/** `body` null clears the stored settings. */
interface Save { body: PlannerSettings | null; saved: (() => void) | undefined }

/** The newest save not yet sent. */
let waiting: Save | null = null;
let sending = false;
let failed = false;
const listeners = new Set<() => void>();
/** The last change, and when the page it was made on was loaded. */
let edited: { page: number; settings: PlannerSettings } | null = null;

async function put(body: PlannerSettings | null): Promise<boolean> {
  try {
    const res = await fetch("/api/pi/settings", {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
    // Without a session the request ends up at the login page.
    return res.ok && !res.redirected;
  } catch {
    return false;
  }
}

async function drain() {
  sending = true;
  while (waiting !== null) {
    const { body, saved } = waiting;
    waiting = null;
    const ok = await put(body);
    if (ok) saved?.();
    failed = !ok;
    listeners.forEach((listener) => listener());
  }
  sending = false;
}

/** `saved` runs once this value, or a newer one in its place, is stored. */
function save(body: PlannerSettings | null, saved?: () => void) {
  waiting = { body, saved: saved ?? waiting?.saved };
  if (!sending) void drain();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * The edit that is newer than what the page loaded at `loadedAt` says: one made on this very page or a
 * later one (the Back button brings the old page's data back), or one the server does not have yet.
 */
const editedSince = (loadedAt: number) => (edited !== null && (sending || failed || edited.page >= loadedAt) ? edited.settings : null);

/** `edited.page` never moves backwards. */
function remember(loadedAt: number, settings: PlannerSettings) {
  edited = { page: Math.max(edited?.page ?? loadedAt, loadedAt), settings };
}

/** The newer edit, if any, which this page now holds too. */
function adopt(loadedAt: number): PlannerSettings | null {
  const settings = editedSince(loadedAt);
  if (settings !== null) remember(loadedAt, settings);
  return settings;
}

/**
 * The planner's settings, kept on the server: `loaded` is what it had when the page was loaded at
 * `loadedAt`. A change shows at once and is saved behind it. Settings still in the browser from before
 * are carried over once.
 */
export function usePlannerSettings(loaded: PlannerSettings | null, loadedAt: number) {
  const [settings, setSettings] = useState<PlannerSettings>(() => adopt(loadedAt) ?? loaded ?? DEFAULT_SETTINGS);
  const notSaved = useSyncExternalStore(subscribe, () => failed, () => false);

  const change = (next: PlannerSettings) => {
    setSettings(next);
    remember(loadedAt, next);
    save(next);
  };
  const reset = () => {
    setSettings(DEFAULT_SETTINGS);
    remember(loadedAt, DEFAULT_SETTINGS);
    forget(SETTINGS_KEY);
    save(null);
  };

  useEffect(() => {
    // What was changed here is newer than the browser's entry.
    if (editedSince(loadedAt) !== null) return;
    const kept = storedJson(SETTINGS_KEY);
    if (loaded === null && typeof kept === "object" && kept !== null && !Array.isArray(kept)) {
      const carried = parseSettings(kept);
      setSettings(carried);
      remember(loadedAt, carried);
      save(carried, () => forget(SETTINGS_KEY));
    } else {
      forget(SETTINGS_KEY);
    }
    // Once, on mount.
  }, []);

  return { settings, change, reset, failed: notSaved };
}
