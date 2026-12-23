// The shapes the Colonies tab works with. No runtime imports: the client bundle uses this file.

export interface ColonyExtractor {
  /** null fields together mean "no program". */
  productTypeId: number | null;
  heads: number;
  qtyPerCycle: number | null;
  cycleSeconds: number | null;
  /** ISO time. */
  installAt: string | null;
  /** ISO time. */
  expiryAt: string | null;
}

export interface ColonyFactoryGroup { /** null: the schematic is not in the game data. */ outputTypeId: number | null; count: number }

export interface Colony {
  characterId: number;
  characterName: string;
  planetId: number;
  planetName: string;
  planetType: string;
  systemId: number;
  systemName: string;
  security: number | null;
  ccLevel: number;
  /** ISO time the owner last opened the planet in game; `stock` is as of then. */
  lastUpdate: string;
  extractors: ColonyExtractor[];
  factories: ColonyFactoryGroup[];
  /** Summed over every building's contents. */
  stock: { typeId: number; amount: number }[];
}

export interface ColonyCharacter { id: number; name: string; planets: number; hasScope: boolean; checkedAt: string | null }

export interface PiColoniesData { characters: ColonyCharacter[]; colonies: Colony[] }
