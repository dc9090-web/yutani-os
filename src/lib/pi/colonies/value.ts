// What a colony's flow is worth a day at Jita, before customs tax and fees. Pure and client-safe.
import type { ColonyFlow, FlowLine } from "./flow.js";

export type PriceIndex = ReadonlyMap<number, { buy: number | null; sell: number | null }>;
export interface ColonyValue { exportsIsk: number; importsIsk: number; perDay: number; unpriced: number[] }

export function colonyValue(flow: ColonyFlow, prices: PriceIndex): ColonyValue {
  const unpriced = new Set<number>();
  const total = (lines: FlowLine[], side: "buy" | "sell"): number =>
    lines.reduce((sum, { typeId, perDay }) => {
      const price = prices.get(typeId)?.[side] ?? null;
      if (price === null) unpriced.add(typeId);
      return sum + perDay * (price ?? 0);
    }, 0);

  const exportsIsk = total(flow.exports, "buy");
  const importsIsk = total(flow.imports, "sell");
  return { exportsIsk, importsIsk, perDay: exportsIsk - importsIsk, unpriced: [...unpriced].sort((a, b) => a - b) };
}
