// The PI page's settings in the browser's local storage. Storage can be blocked by the browser; the
// page then just forgets its settings.

export function store(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* not remembered */ }
}

export function forget(key: string): void {
  try { localStorage.removeItem(key); } catch { /* nothing was remembered */ }
}

/** The stored value parsed as JSON, or null when there is none or it is broken. */
export function storedJson(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; }
}
