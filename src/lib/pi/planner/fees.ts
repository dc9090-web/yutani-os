// Market fees, customs tax and the program-length scaling. Pure and client-safe.
import type { PiTier } from "../groups.js";
import {
  DECAY_PER_QUARTER_HOUR,
  HIGHSEC_NPC_TAX,
  HIGHSEC_SKILL_CUT,
  RATE_REFERENCE_DAYS,
  TAX_BASE,
} from "./rules.js";

/**
 * Sales tax as a fraction of the sale, by Accounting level.
 * Source: EVE University wiki, "Trading" (https://wiki.eveuniversity.org/Trading, last edited and
 * read 23 December 2026): 7.5% × (1 − 11% × Accounting level).
 */
export function salesTax(accounting: number): number {
  return 0.075 * (1 - 0.11 * accounting);
}

/**
 * Broker fee at an NPC station as a fraction of the order, by Broker Relations level. Standings are
 * ignored, as is the 100 ISK minimum per order.
 * Source: EVE University wiki, "Trading" (https://wiki.eveuniversity.org/Trading, last edited and
 * read 23 December 2026): 3% − 0.3% × Broker Relations level − standings terms.
 */
export function brokerFee(brokerRelations: number): number {
  return 0.03 - 0.003 * brokerRelations;
}

/** Customs rate at a player-owned high-sec office: the NPC part left after skills plus the owner's. */
export function highsecRate(customsCodeExpertise: number, ownerTax: number): number {
  return HIGHSEC_NPC_TAX - HIGHSEC_SKILL_CUT * customsCodeExpertise + ownerTax;
}

/** Average output of a program of this length as a fraction of its undecayed rate. */
function decayAverage(days: number): number {
  const x = DECAY_PER_QUARTER_HOUR * days * 24 * 4;
  return Math.log(1 + x) / x;
}

/**
 * What to multiply a 3-day extraction rate by for a program of `days` days. An approximation: it
 * leaves out the game's cycle-by-cycle noise. See DECAY_PER_QUARTER_HOUR for the source.
 */
export function programFactor(days: number): number {
  return decayAverage(days) / decayAverage(RATE_REFERENCE_DAYS);
}

/** Customs tax in ISK for exporting one unit. */
export function exportFee(tier: PiTier, rate: number): number {
  return TAX_BASE[tier]! * rate;
}

/** Customs tax in ISK for importing one unit: half the export fee. */
export function importFee(tier: PiTier, rate: number): number {
  return exportFee(tier, rate) / 2;
}
