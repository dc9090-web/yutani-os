// What an extractor program yields. Pure and client-safe.
import { DECAY_PER_QUARTER_HOUR } from "../planner/rules.js";
import type { ColonyExtractor } from "./types.js";

/** Strength of the cycle-to-cycle wave in CCP's calculation. */
export const NOISE = 0.8;

export interface Program {
  productTypeId: number;
  heads: number;
  qtyPerCycle: number;
  cycleSeconds: number;
  installMs: number;
  expiryMs: number;
}

/** The extractor's program, or null when it has none (any of product, quantity, cycle, install, expiry missing, or expiry ≤ install). */
export function programOf(e: ColonyExtractor): Program | null {
  const { productTypeId, heads, qtyPerCycle, cycleSeconds, installAt, expiryAt } = e;
  // A cycle of no length would make an endless program.
  if (productTypeId === null || qtyPerCycle === null || !cycleSeconds || installAt === null || expiryAt === null) return null;
  const installMs = Date.parse(installAt);
  const expiryMs = Date.parse(expiryAt);
  return expiryMs > installMs ? { productTypeId, heads, qtyPerCycle, cycleSeconds, installMs, expiryMs } : null;
}

/**
 * Units each cycle pays out, decay and noise included. CCP's developer documentation, "Planetary
 * Interaction" (https://developers.eveonline.com/docs/guides/pi/, read 24 December 2026).
 */
export function cycleOutputs(qtyPerCycle: number, cycleSeconds: number, programSeconds: number): number[] {
  const barWidth = cycleSeconds / 900;
  const phase = qtyPerCycle ** 0.7;
  return Array.from({ length: Math.floor(programSeconds / cycleSeconds) }, (_, i) => {
    const t = (i + 0.5) * barWidth;
    const decay = qtyPerCycle / (1 + t * DECAY_PER_QUARTER_HOUR);
    const wave = Math.max((Math.cos(phase + t / 12) + Math.cos(phase / 2 + t * 0.2) + Math.cos(t * 0.5)) / 3, 0);
    return Math.floor(barWidth * decay * (1 + NOISE * wave));
  });
}

const outputsOf = (p: Program): number[] => cycleOutputs(p.qtyPerCycle, p.cycleSeconds, (p.expiryMs - p.installMs) / 1000);
const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);

export function programTotal(p: Program): number {
  return sum(outputsOf(p));
}

/** Units paid out by `atMs`: the cycles finished by then, none before install, all after expiry. */
export function extractedBy(p: Program, atMs: number): number {
  const finished = Math.max(0, Math.floor((atMs - p.installMs) / (p.cycleSeconds * 1000)));
  return sum(outputsOf(p).slice(0, finished));
}

/** Average units an hour over the whole program; 0 for a program of no cycles. */
export function programRate(p: Program): number {
  return programTotal(p) / ((p.expiryMs - p.installMs) / 3_600_000);
}

export const isRunning = (p: Program, atMs: number): boolean => p.installMs <= atMs && atMs < p.expiryMs;
