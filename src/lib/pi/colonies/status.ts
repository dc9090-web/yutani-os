// When a colony next needs its owner. Pure and client-safe.
import type { ColonyFlow } from "./flow.js";
import { programOf } from "./program.js";
import type { Colony } from "./types.js";

export type AttentionState = "expired" | "soon" | "ok" | "idle";
export type DueReason = "extractor" | "noProgram" | "inputs";
export type AttentionReason = DueReason | "idle";
export interface Attention { state: AttentionState; reason: AttentionReason; /** null for idle */ atMs: number | null }
export const SOON_MS = 24 * 60 * 60 * 1000;

/** Everything the colony waits for, in the order a tie is settled. `atMs` null: now. */
export function colonyDue(colony: Colony, flow: ColonyFlow): { reason: DueReason; atMs: number | null }[] {
  const programs = colony.extractors.map(programOf);
  return [
    ...programs.filter((p) => p === null).map(() => ({ reason: "noProgram" as const, atMs: null })),
    ...programs.filter((p) => p !== null).map((p) => ({ reason: "extractor" as const, atMs: p.expiryMs })),
    ...flow.imports.map((i) => ({ reason: "inputs" as const, atMs: i.runsOutMs })),
  ];
}

export function colonyAttention(colony: Colony, flow: ColonyFlow, atMs: number): Attention {
  // The sort is stable, so a tie keeps the order of the list.
  const due = colonyDue(colony, flow).map((d) => ({ reason: d.reason, atMs: d.atMs ?? atMs }));
  const first = due.sort((a, b) => a.atMs - b.atMs)[0];
  if (!first) return { state: "idle", reason: "idle", atMs: null };
  const state = first.atMs <= atMs ? "expired" : first.atMs - atMs <= SOON_MS ? "soon" : "ok";
  return { state, ...first };
}

/** Soonest first; idle last; ties by character name, then planet name. */
export function byAttention<T extends { attention: Attention; colony: Colony }>(a: T, b: T): number {
  const x = a.attention.atMs ?? Infinity;
  const y = b.attention.atMs ?? Infinity;
  if (x !== y) return x < y ? -1 : 1;
  return a.colony.characterName.localeCompare(b.colony.characterName) || a.colony.planetName.localeCompare(b.colony.planetName);
}
