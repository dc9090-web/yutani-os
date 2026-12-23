// A colony's goods a day, from its extractors' program averages and its factories' recipes. Routes,
// links and storage are not modelled. Pure and client-safe.
import type { PiProduct, PiRecipe } from "../types.js";
import { isRunning, programOf, programRate } from "./program.js";
import type { Colony } from "./types.js";

export type RecipeIndex = ReadonlyMap<number, Pick<PiProduct, "typeId" | "tier" | "recipe">>;
export interface FlowLine { typeId: number; perDay: number }
export interface FactoryFlow { outputTypeId: number; count: number; /** 0..1 of full rate */ share: number }
export interface ImportLine extends FlowLine { stock: number; /** ms */ runsOutMs: number }
export interface ColonyFlow { exports: FlowLine[]; imports: ImportLine[]; factories: FactoryFlow[]; unknownFactories: number }

/** Below this a line is what floating-point subtraction left over, not goods. */
const NOTHING = 1e-6;
const DAY_SECONDS = 86_400;

const add = (map: Map<number, number>, typeId: number, amount: number): void => {
  map.set(typeId, (map.get(typeId) ?? 0) + amount);
};

const lines = (map: Map<number, number>): FlowLine[] =>
  [...map]
    .filter(([, perDay]) => perDay > NOTHING)
    .map(([typeId, perDay]) => ({ typeId, perDay }))
    .sort((a, b) => a.typeId - b.typeId);

export function colonyFlow(colony: Colony, index: RecipeIndex, atMs: number): ColonyFlow {
  /** What is extracted or made here and not yet consumed. A type with a key here is never imported. */
  const left = new Map<number, number>();
  for (const e of colony.extractors) {
    const p = programOf(e);
    if (p) add(left, p.productTypeId, isRunning(p, atMs) ? programRate(p) * 24 : 0);
  }

  const groups: { outputTypeId: number; count: number; tier: number; recipe: PiRecipe }[] = [];
  let unknownFactories = 0;
  for (const { outputTypeId, count } of colony.factories) {
    const product = outputTypeId === null ? undefined : index.get(outputTypeId);
    if (!product?.recipe) {
      unknownFactories += count;
      continue;
    }
    groups.push({ outputTypeId: product.typeId, count, tier: product.tier, recipe: product.recipe });
    add(left, product.typeId, 0);
  }
  // Lowest tier first, so a group's inputs are all made before it takes them.
  groups.sort((a, b) => a.tier - b.tier || a.outputTypeId - b.outputTypeId);

  const imported = new Map<number, number>();
  const factories = groups.map(({ outputTypeId, count, recipe }): FactoryFlow => {
    const fullRuns = (count * DAY_SECONDS) / recipe.cycleSeconds;
    const runs = Math.min(fullRuns, ...recipe.inputs.map((i) => (left.get(i.typeId) ?? Infinity) / i.quantity));
    for (const { typeId, quantity } of recipe.inputs) {
      if (left.has(typeId)) add(left, typeId, -runs * quantity);
      else add(imported, typeId, runs * quantity);
    }
    add(left, outputTypeId, runs * recipe.outputQuantity);
    return { outputTypeId, count, share: runs / fullRuns };
  });

  const stock = new Map<number, number>();
  for (const s of colony.stock) add(stock, s.typeId, s.amount);
  const seenMs = Date.parse(colony.lastUpdate);
  const imports = lines(imported).map((line): ImportLine => {
    const held = stock.get(line.typeId) ?? 0;
    return { ...line, stock: held, runsOutMs: seenMs + (held / line.perDay) * DAY_SECONDS * 1000 };
  });

  return { exports: lines(left), imports, factories, unknownFactories };
}
