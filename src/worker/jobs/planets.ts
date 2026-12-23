import type { CharacterSyncJob } from "../scheduler.js";
import type { components } from "../../lib/esi/types.gen.js";
import { hasScope, PLANETS_SCOPE } from "../../lib/auth/sso.js";
import { getCharacter } from "../../lib/db/characters.js";
import { replaceColonies, type ColonyPinRow, type ColonyWrite } from "../../lib/db/pi-colonies.js";

export const PLANETS_INTERVAL_MS = 30 * 60 * 1000;
export const PLANETS_RETRY_MS = 15 * 60 * 1000;

type EsiColonies = components["schemas"]["CharactersCharacterIdPlanetsGet"];
type EsiPin = components["schemas"]["CharactersCharacterIdPlanetsPlanetIdGet"]["pins"][number];

export interface PlanetsJobDeps {
  getCharacter: (id: number) => Promise<{ scopes: string[] } | null>;
  replaceColonies: (characterId: number, colonies: ColonyWrite[]) => Promise<number>;
}

const date = (v: string | undefined): Date | null => (v === undefined ? null : new Date(v));

// The schema says seconds, but CCP's own example multiplies by 60. The game's shortest cycle is
// 15 minutes, so a value under 900 can only be minutes.
const cycleSeconds = (v: number | undefined): number | null =>
  v === undefined ? null : v < 900 ? v * 60 : v;

function toPin(p: EsiPin): ColonyPinRow {
  const extractor = p.extractor_details;
  return {
    pinId: p.pin_id, typeId: p.type_id,
    schematicId: p.schematic_id ?? p.factory_details?.schematic_id ?? null,
    productTypeId: extractor?.product_type_id ?? null,
    qtyPerCycle: extractor?.qty_per_cycle ?? null,
    cycleSeconds: cycleSeconds(extractor?.cycle_time),
    heads: extractor?.heads.length ?? null,
    installTime: date(p.install_time), expiryTime: date(p.expiry_time), lastCycleStart: date(p.last_cycle_start),
    contents: (p.contents ?? []).map((c) => ({ typeId: c.type_id, amount: c.amount })),
  };
}

export function createPlanetsJob(deps: PlanetsJobDeps): CharacterSyncJob {
  return {
    name: "planets",
    intervalMs: PLANETS_INTERVAL_MS,
    retryMs: PLANETS_RETRY_MS,
    async run({ characterId, esi }) {
      if (!hasScope(await deps.getCharacter(characterId), PLANETS_SCOPE)) return 0;

      const list = (await esi.get<EsiColonies>(`/characters/${characterId}/planets`, { characterId })).data;
      // Every colony is read before the write, so a failed request leaves the stored ones whole.
      const colonies: ColonyWrite[] = [];
      for (const c of list) {
        const detail = (await esi.get<{ pins: EsiPin[] }>(
          `/characters/${characterId}/planets/${c.planet_id}`, { characterId })).data;
        colonies.push({
          planetId: c.planet_id, solarSystemId: c.solar_system_id, planetType: c.planet_type,
          upgradeLevel: c.upgrade_level, lastUpdate: new Date(c.last_update), pins: detail.pins.map(toPin),
        });
      }
      return deps.replaceColonies(characterId, colonies);
    },
  };
}

export const planetsJob: CharacterSyncJob = createPlanetsJob({ getCharacter, replaceColonies });
