import { describe, it, expect } from "vitest";
import { PI_GROUP_IDS, PI_GROUP_TIERS, PI_TIER_LABELS } from "../../src/lib/pi/groups.js";
import { fixtureRecord } from "../sde/fixture.js";

const GROUP_NAMES: Record<number, string[]> = {
  0: ["Planet Liquid-Gas - Raw Resource", "Planet Organic - Raw Resource", "Planet Solid - Raw Resource"],
  1: ["Basic Commodities - Tier 1"],
  2: ["Refined Commodities - Tier 2"],
  3: ["Specialized Commodities - Tier 3"],
  4: ["Advanced Commodities - Tier 4"],
};

describe("PI groups", () => {
  it("lists the seven PI groups, each under the tier its SDE name says", async () => {
    expect(PI_GROUP_IDS).toHaveLength(7);
    const byTier: Record<number, string[]> = {};
    for (const id of PI_GROUP_IDS) {
      const name = ((await fixtureRecord("groups.jsonl", id)).name as { en: string }).en;
      (byTier[PI_GROUP_TIERS[id]] ??= []).push(name);
    }
    for (const names of Object.values(byTier)) names.sort();
    expect(byTier).toEqual(GROUP_NAMES);
  });

  it("labels the five tiers", () => {
    expect(PI_TIER_LABELS).toEqual(["Raw", "Processed", "Refined", "Specialized", "Advanced"]);
  });
});
