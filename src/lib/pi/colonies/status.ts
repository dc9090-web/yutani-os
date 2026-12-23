// When a colony next needs its owner. Pure and client-safe.
import type { ColonyFlow } from "./flow.js";
import { programOf } from "./program.js";
import type { Colony } from "./types.js";

export type AttentionState = "expired" | "soon" | "ok" | "idle";
export type AttentionReason = "extractor" | "noProgram" | "inputs" | "idle";
export interface Attention { state: AttentionState; reason: AttentionReason; /** null for idle */ atMs: number | null }
export const SOON_MS = 24 * 60 * 60 * 1000;

export function colonyAttention(colony: Colony, flow: ColonyFlow, atMs: number): Attention {
  const programs = colony.extractors.map(programOf);
  // In the order a tie is settled: the sort below keeps it.
  const due: { reason: AttentionReason; atMs: number }[] = [
    ...programs.filter((p) => p === null).map(() => ({ reason: "noProgram" as const, atMs })),
    ...programs.filter((p) => p !== null).map((p) => ({ reason: "extractor" as const, atMs: p.expiryMs })),
    ...flow.imports.map((i) => ({ reason: "inputs" as const, atMs: i.runsOutMs })),
  ];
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
