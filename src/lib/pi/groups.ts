// Planetary Interaction product groups. No imports: the client bundle uses this file.

/** Raw, Processed, Refined, Specialized, Advanced. */
export type PiTier = 0 | 1 | 2 | 3 | 4;

export const PI_TIER_LABELS = ["Raw", "Processed", "Refined", "Specialized", "Advanced"] as const;

/** SDE group id → tier. */
export const PI_GROUP_TIERS: Readonly<Record<number, PiTier>> = {
  1032: 0, // Planet Solid - Raw Resource
  1033: 0, // Planet Liquid-Gas - Raw Resource
  1035: 0, // Planet Organic - Raw Resource
  1042: 1, // Basic Commodities - Tier 1
  1034: 2, // Refined Commodities - Tier 2
  1040: 3, // Specialized Commodities - Tier 3
  1041: 4, // Advanced Commodities - Tier 4
};

export const PI_GROUP_IDS: readonly number[] = Object.keys(PI_GROUP_TIERS).map(Number);
