// Planetary Interaction game rules the planner's maths uses. Constants only, client-safe.
// Sources unless noted: EVE University wiki (Planetary Industry, Planetary buildings, Colony
// management) and the game data, as set out in docs/superpowers/specs/2026-12-23-pi-planner-design.md.

/** Power (MW) and CPU (tf) of the command center, by level 0..5. */
export const COMMAND_CENTER: readonly { power: number; cpu: number }[] = [
  { power: 6_000, cpu: 1_675 },
  { power: 9_000, cpu: 7_057 },
  { power: 12_000, cpu: 12_136 },
  { power: 15_000, cpu: 17_215 },
  { power: 17_000, cpu: 21_315 },
  { power: 19_000, cpu: 25_415 },
];

export const COMMAND_CENTER_COST = 81_000;

/** ISK to reach command center level 1..5 from the level below; index 0 is level 1. */
export const UPGRADE_COST: readonly number[] = [580_000, 930_000, 1_200_000, 1_500_000, 2_100_000];

export interface BuildingSpec {
  power: number;
  cpu: number;
  /** ISK to build. */
  cost: number;
  /** Storage in m³. */
  capacity?: number;
}

export const BUILDING: Readonly<
  Record<"ecu" | "head" | "basic" | "advanced" | "hightech" | "storage" | "launchpad", BuildingSpec>
> = {
  ecu: { power: 2_600, cpu: 400, cost: 45_000 },
  head: { power: 550, cpu: 110, cost: 0 },
  basic: { power: 800, cpu: 200, cost: 75_000 },
  advanced: { power: 700, cpu: 500, cost: 250_000 },
  hightech: { power: 400, cpu: 1_100, cost: 525_000 },
  storage: { power: 700, cpu: 500, cost: 250_000, capacity: 12_000 },
  launchpad: { power: 700, cpu: 3_600, cost: 900_000, capacity: 10_000 },
};

export const MAX_HEADS_PER_ECU = 10;

/** Shortest and longest extraction program, in hours. */
export const MIN_PROGRAM_HOURS = 1;
export const MAX_PROGRAM_HOURS = 336;

/** Flat allowance for links, whose cost depends on a layout the planner does not make. Heads are not buildings. */
export const LINK_RESERVE = { power: 500, powerPerBuilding: 15, cpu: 400, cpuPerBuilding: 20 };

/** Customs tax base in ISK per unit, by tier 0..4. */
export const TAX_BASE: readonly number[] = [5, 400, 7_200, 60_000, 1_200_000];

/** NPC part of the high-sec customs rate before skills. */
export const HIGHSEC_NPC_TAX = 0.1;
/** Taken off the NPC part per level of Customs Code Expertise. */
export const HIGHSEC_SKILL_CUT = 0.01;
/** Rate at a low-sec NPC customs office. */
export const LOWSEC_NPC_TAX = 0.17;

/** The Barren planet type, which has every kind of building. */
export const BARREN = 2016;

/** The only planet types that can hold a High-Tech Production Plant. */
export const HIGHTECH_PLANET_NAMES = ["Barren", "Temperate"] as const;

// Extractor output decay per 15 minutes. CCP's developer documentation, "Planetary Interaction"
// (https://developers.eveonline.com/docs/guides/pi/, undated page, read 23 December 2026): decay
// factor 0.012 (dogma attribute 1683), with time counted in units of 900 seconds.
export const DECAY_PER_QUARTER_HOUR = 0.012;

/** The program length, in days, at which every extraction rate is quoted. */
export const RATE_REFERENCE_DAYS = 3;
