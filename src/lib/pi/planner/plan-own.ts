// The plan when nothing is bought: whole chains fed by the owner's own extraction planets. Pure and
// client-safe.
//
// Rulings where the design is silent:
// - A chain is one final factory planet in full, and whole planets for every stage below it.
// - Factory planets run only what the chain needs. Extraction planets always run in full; what they
//   make beyond the need is sold in Jita, paying export tax and market fees. Surplus of a product
//   without a price is left on the planet: not sold, not taxed, and counted as a missing price.
// - A chain's profit is split evenly across its slots. A slot's `result` is that planet's setup on
//   its own, running in full; a price it lacks reads as 0 there, and never enters the plan's profit.
// - Factory slots go to the characters with the highest Customs Code Expertise, extraction slots to
//   the lowest, ties by name. Characters may differ in command center level, so a stage takes
//   planets until their own outputs cover the need, which is the rounded-up count when they do not.
import type { PiMarketData, PiPrice, PiProduct, PiSystemPlanet } from "../types.js";
import { evaluateChains, type ChainResult, type ChainStage } from "./chains.js";
import { indexProducts } from "./fit.js";
import type { Draft, PlanInput, PlanSlot, Seat, Trade } from "./plan.js";
import { economicsFor, evaluateSetup, listSetups, marketFees, sellPrice, type SetupResult } from "./setups.js";
import { planetEconomics } from "./systems.js";

export interface PlacedPlanet {
  planet: PiSystemPlanet;
  place: NonNullable<PlanSlot["place"]>;
}

interface ChainPlanet {
  seat: Seat;
  result: SetupResult;
  place: PlanSlot["place"];
}

/** A chain on actual planets. */
interface Layout {
  productId: number;
  planets: ChainPlanet[];
  trades: Trade[];
  /** ISK per day, whole chain. */
  profit: number;
}

/** Fraction of a need that may stay uncovered, and of surplus that counts as none: rounding only. */
const EPSILON = 1e-9;

const NO_PRICE: PiPrice = {
  sell: null, buy: null, sellPercentile: null, buyPercentile: null,
  sellVolume: null, buyVolume: null, sellOrders: null, buyOrders: null, jitaAt: "",
};

/** Goods inside a chain need no price, but `evaluateSetup` asks for one. */
function withStandInPrices(products: PiProduct[]): PiProduct[] {
  return products.map((p) => {
    const price = p.price ?? NO_PRICE;
    const { sellPercentile, buyPercentile } = price;
    return { ...p, price: { ...price, sellPercentile: sellPercentile ?? 0, buyPercentile: buyPercentile ?? 0 } };
  });
}

/** The market with only the planet types that still have a free planet, those with most free first:
 *  a chain takes the first of equally good types. */
function restrictTo(data: PiMarketData, free: PlacedPlanet[]): PiMarketData {
  const count = new Map<number, number>();
  for (const { planet } of free) count.set(planet.typeId, (count.get(planet.typeId) ?? 0) + 1);
  return {
    ...data,
    products: data.products.map((p) => ({ ...p, planetTypeIds: p.planetTypeIds.filter((id) => count.has(id)) })),
    planetTypes: data.planetTypes
      .filter((t) => count.has(t.typeId))
      .sort((a, b) => count.get(b.typeId)! - count.get(a.typeId)! || a.typeId - b.typeId),
  };
}

/** Each planet's setup on its own, evaluated once. */
function resultFinder(input: PlanInput, data: PiMarketData) {
  const { settings, seller, obs } = input;
  const index = indexProducts(data.products);
  const specs = new Map(listSetups(data).map((spec) => [spec.id, spec]));
  const known = new Map<string, SetupResult | null>();
  return (productId: number, owner: Seat["character"], planet: PiSystemPlanet | null): SetupResult | null => {
    const id = planet ? `x:${productId}:${planet.typeId}` : `f:${productId}:1`;
    // Of the owner's skills, only the command center level matters to low-sec extraction.
    const key = planet ? `${id}:${planet.id}:${owner.ccLevel}` : `${id}:${owner.id}`;
    const before = known.get(key);
    if (before !== undefined) return before;
    const spec = specs.get(id);
    const eco = planet
      ? planetEconomics(planet, { data, index, settings, seller, owner, obs })
      : economicsFor("factory", settings, seller, owner);
    const result = spec ? evaluateSetup(spec, index, data, eco) : null;
    known.set(key, result);
    return result;
  };
}

export interface ChainsPlaced {
  /** Products that could be made but have no price. */
  unpriced: number;
  /**
   * Whether, once no more chains could be placed, the share cap still kept out a profitable one that
   * had the slots and planets. It then answers for any slot left empty, even if single setups take
   * those planets later: the chain would also have filled slots with factories, which need none.
   */
  capped: boolean;
}

/**
 * Places chains while one makes a profit and fits, best profit per planet first. `planets` are those
 * of the chosen systems, in order.
 */
export function placeChains(input: PlanInput, draft: Draft, planets: PlacedPlanet[]): ChainsPlaced {
  const { settings, seller } = input;
  const data: PiMarketData = { ...input.data, products: withStandInPrices(input.data.products) };
  const index = indexProducts(data.products);
  const resultOf = resultFinder(input, data);
  // Seats come sorted by name, which settles ties.
  const lowTax = [...draft.seats].sort((a, b) => b.character.customsCodeExpertise - a.character.customsCodeExpertise);
  const highTax = [...draft.seats].sort((a, b) => a.character.customsCodeExpertise - b.character.customsCodeExpertise);
  // No command center of level 0 holds a launchpad, so its owner cannot stand for the others.
  const firstFree = (seats: Seat[]) => seats.find((s) => draft.free(s) > 0 && s.character.ccLevel > 0)?.character;
  const priceOf = (productId: number) => sellPrice(input.index.get(productId)!, settings);

  /** The chains the free slots and planets could start, judged by the characters next in line. */
  const chainsLeft = (free: PlacedPlanet[]): ChainResult[] => {
    const [maker, extractor] = [firstFree(lowTax), firstFree(highTax)];
    if (!maker || !extractor) return [];
    return evaluateChains(
      index,
      restrictTo(data, free),
      economicsFor("extract", settings, seller, extractor),
      economicsFor("factory", settings, seller, maker),
    ).filter((chain) => chain.stages[0]!.via === "factory");
  };

  /** The chain on actual slots and planets, or null when there are too few. */
  const layOut = (chain: ChainResult, free: PlacedPlanet[]): Layout | null => {
    const chosen: ChainPlanet[] = [];
    const hasRoom = (seat: Seat) => draft.free(seat) > chosen.filter((c) => c.seat === seat).length;
    const inUse = new Set<number>();

    const nextPlanet = ({ productId, via, planetTypeId }: ChainStage): ChainPlanet | null => {
      for (const seat of via === "factory" ? lowTax : highTax) {
        if (!hasRoom(seat)) continue;
        let best: ChainPlanet | null = null;
        if (via === "factory") {
          const result = resultOf(productId, seat.character, null);
          if (result) best = { seat, result, place: null };
        } else {
          for (const { planet, place } of free) {
            if (planet.typeId !== planetTypeId || inUse.has(planet.id)) continue;
            const result = resultOf(productId, seat.character, planet);
            if (result && (!best || result.outputPerDay > best.result.outputPerDay)) best = { seat, result, place };
          }
        }
        if (best) return best;
      }
      return null;
    };

    const trades: Trade[] = [];
    let revenue = 0;
    let customs = 0;
    const sell = (productId: number, units: number, price: number) => {
      revenue += units * price;
      trades.push({ productId, side: "sold", units: units * settings.resetDays });
    };

    for (const stage of chain.stages) {
      const { productId, via, unitsPerDay } = stage;
      const price = priceOf(productId);
      const inFull = via === "extract" && price !== null;
      let left = unitsPerDay;
      while (left > unitsPerDay * EPSILON) {
        const next = nextPlanet(stage);
        if (!next) return null;
        chosen.push(next);
        if (next.place) inUse.add(next.place.planetId);
        const { outputPerDay, importTax, exportTax } = next.result;
        const shipped = inFull ? outputPerDay : Math.min(left, outputPerDay);
        customs += (shipped * (importTax + exportTax)) / outputPerDay;
        left -= shipped;
      }
      const surplus = -left;
      if (inFull && surplus > unitsPerDay * EPSILON) sell(productId, surplus, price);
    }
    sell(chain.productId, chain.unitsPerDay, priceOf(chain.productId)!);

    const eco = economicsFor("factory", settings, seller, seller);
    const profit = revenue - customs - marketFees(eco, revenue, 0);
    return { productId: chain.productId, planets: chosen, trades, profit };
  };

  /** Places the best chain that fits. "capped" when only the share cap kept profitable ones out. */
  const placeBest = (chains: ChainResult[], free: PlacedPlanet[]): "placed" | "capped" | "none" => {
    const perPlanet = (l: Layout) => l.profit / l.planets.length;
    const layouts = chains
      .flatMap((chain) => (priceOf(chain.productId) === null ? [] : (layOut(chain, free) ?? [])))
      .filter((layout) => layout.profit > 0)
      .sort((a, b) => perPlanet(b) - perPlanet(a) || a.productId - b.productId);
    for (const layout of layouts) {
      const { productId, trades } = layout;
      const against = draft.refusals(trades);
      if (against.length > 0) {
        draft.refuse(against);
        continue;
      }
      layout.planets.forEach(({ seat, result, place }, i) => {
        const slot: PlanSlot = {
          characterId: seat.character.id, result, place, chainProductId: productId, profit: perPlanet(layout),
        };
        // The trades belong to the chain, not to one of its planets.
        draft.place(seat, slot, i === 0 ? trades : []);
      });
      return "placed";
    }
    return layouts.length > 0 ? "capped" : "none";
  };

  const freePlanets = () => planets.filter(({ place }) => !draft.isTaken(place));
  let free = freePlanets();
  let chains = chainsLeft(free);
  const unpriced = chains.filter((chain) => priceOf(chain.productId) === null).length;
  let outcome = placeBest(chains, free);
  while (outcome === "placed") {
    free = freePlanets();
    chains = chainsLeft(free);
    outcome = placeBest(chains, free);
  }
  return { unpriced, capped: outcome === "capped" };
}
