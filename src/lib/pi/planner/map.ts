// Routes over the stargate map. Pure and client-safe.

export const JITA_SYSTEM_ID = 30000142;
export const MAX_SEARCH_JUMPS = 12;

export interface RouteFigure { jumps: number; lowsecJumps: number }

/** Breadth-first from `origin` over undirected edges, out to `maxJumps`. Among shortest routes to a
 *  system, `lowsecJumps` is the fewest non-high-sec systems entered. The origin itself is absent. */
export function routesFrom(
  origin: number,
  edges: readonly (readonly [number, number])[],
  isHighsec: (systemId: number) => boolean,
  maxJumps: number,
): Map<number, RouteFigure> {
  const neighbours = new Map<number, number[]>();
  const link = (from: number, to: number) => {
    const list = neighbours.get(from);
    if (list) list.push(to);
    else neighbours.set(from, [to]);
  };
  for (const [a, b] of edges) {
    link(a, b);
    link(b, a);
  }

  const routes = new Map<number, RouteFigure>();
  let layer = new Map<number, number>([[origin, 0]]); // system -> lowsecJumps
  for (let jumps = 1; jumps <= maxJumps && layer.size > 0; jumps++) {
    const next = new Map<number, number>();
    for (const [from, lowsecSoFar] of layer) {
      for (const to of neighbours.get(from) ?? []) {
        if (to === origin || routes.has(to)) continue;
        const lowsecJumps = lowsecSoFar + (isHighsec(to) ? 0 : 1);
        if (lowsecJumps < (next.get(to) ?? Infinity)) next.set(to, lowsecJumps);
      }
    }
    for (const [id, lowsecJumps] of next) routes.set(id, { jumps, lowsecJumps });
    layer = next;
  }
  return routes;
}
