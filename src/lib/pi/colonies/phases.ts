// The moments at which what colonies make changes, so a client can be handed every state ahead of time.
// Pure and client-safe.
import { programOf } from "./program.js";
import type { Colony } from "./types.js";

/** 0, then every distinct program start and end of these colonies, ascending: a flow is constant in between. */
export function phaseStarts(colonies: Colony[]): number[] {
  const changes = colonies
    .flatMap((c) => c.extractors.map(programOf))
    .flatMap((p) => (p === null ? [] : [p.installMs, p.expiryMs]));
  return [...new Set([0, ...changes])].sort((a, b) => a - b);
}

/** `build` at each start, equal neighbours merged; `from` is null for the first and ISO for the rest. */
export function phasesOf<T extends object>(starts: number[], build: (atMs: number) => T): (T & { from: string | null })[] {
  const out: (T & { from: string | null })[] = [];
  let last: string | undefined;
  for (const start of starts) {
    const built = build(start);
    const read = JSON.stringify(built);
    if (read === last) continue;
    out.push({ from: out.length === 0 ? null : new Date(start).toISOString(), ...built });
    last = read;
  }
  return out;
}
