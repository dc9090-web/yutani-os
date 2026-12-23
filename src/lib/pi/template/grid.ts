// Where a template's buildings stand: a hexagonal grid filled in a spiral from its centre. The
// centre is on the planet's equator, where latitude and longitude steps are the same length. Pure
// and client-safe.

/** Radians between neighbours. EVE's own templates use 0.0120 to 0.0122, whatever the planet's size. */
export const GRID_STEP = 0.0125;

interface Hex {
  q: number;
  r: number;
}

/** The six neighbours of a hex, in the order the spiral turns. */
const DIRECTIONS: readonly Hex[] = [
  { q: 1, r: 0 }, { q: 0, r: 1 }, { q: -1, r: 1 }, { q: -1, r: 0 }, { q: 0, r: -1 }, { q: 1, r: -1 },
];

/** The first place of a ring: ring r has 6r places. */
const ringStart = (ring: number): number => (ring === 0 ? 0 : 1 + 3 * ring * (ring - 1));

/** The n-th place of the spiral, n from 0 (the centre): its ring and axial hex coordinates. */
export function hexAt(n: number): { ring: number; q: number; r: number } {
  if (n === 0) return { ring: 0, q: 0, r: 0 };
  let ring = 1;
  while (n >= ringStart(ring + 1)) ring++;
  const place = n - ringStart(ring);
  // A ring is six sides of `ring` places. Side s starts at the corner in direction s and runs
  // towards the next corner, which is direction s + 2.
  const side = Math.floor(place / ring);
  const along = place % ring;
  const corner = DIRECTIONS[side]!;
  const step = DIRECTIONS[(side + 2) % 6]!;
  return { ring, q: corner.q * ring + step.q * along, r: corner.r * ring + step.r * along };
}

export function positionOf(hex: { q: number; r: number }): { la: number; lo: number } {
  return {
    la: Math.PI / 2 + GRID_STEP * (Math.sqrt(3) / 2) * hex.r,
    lo: Math.PI + GRID_STEP * (hex.q + hex.r / 2),
  };
}

/** Great-circle angle between two positions, in radians. */
export function angleBetween(a: { la: number; lo: number }, b: { la: number; lo: number }): number {
  // The haversine form: the plain cosine rule loses its precision at angles this small.
  const h = Math.sin((a.la - b.la) / 2) ** 2
    + Math.sin(a.la) * Math.sin(b.la) * Math.sin((a.lo - b.lo) / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The spiral index of the first neighbour one ring closer to the centre; null for the centre. */
export function parentOf(n: number): number | null {
  const { ring, q, r } = hexAt(n);
  if (ring === 0) return null;
  let candidate = ringStart(ring - 1);
  const isNeighbour = (hex: Hex) => DIRECTIONS.some((d) => hex.q === q + d.q && hex.r === r + d.r);
  // Every hex has a neighbour in the ring inside its own, so this ends within that ring.
  while (!isNeighbour(hexAt(candidate))) candidate++;
  return candidate;
}
