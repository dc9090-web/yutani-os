// What the tests of the Planner tab's "Where" section share: a small map, and a stand-in for the endpoint.
import { vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import { PiPlanner } from "../../../src/app/pi/PiPlanner.js";
import type { ColoniesTotal } from "../../../src/lib/pi/colonies/total.js";
import type { PlannerSettings } from "../../../src/lib/pi/planner/settings.js";
import type { ObservationWrite } from "../../../src/lib/pi/planner/observations.js";
import type { PiMarketData, PiObservations, PiPrice, PiSystem, PlannerCharacter } from "../../../src/lib/pi/types.js";
import {
  lowsecSystem, marketData, PA, PB, PC, PLANET_AB, PLANET_C, plannerCharacter, PRODUCTS, SP2, withPrices, XAB, XAC,
} from "../../pi/planner/fixtures.js";

export const KEY = "pi.planner";
export const NO_OBSERVATIONS: PiObservations = { planets: [], resources: [] };

const PRICES: Record<number, Partial<PiPrice>> = {
  [PA]: { sellPercentile: 450, buyPercentile: 400 },
  [PB]: { sellPercentile: 450, buyPercentile: 390 },
  [PC]: { sellPercentile: 450, buyPercentile: 10 },
  [XAB]: { sellPercentile: 11_700, buyPercentile: 11_000 },
  [XAC]: { sellPercentile: 11_000, buyPercentile: 10_000 },
  [SP2]: { sellPercentile: 62_000, buyPercentile: 60_000 },
};
/** Processed C sells for less than its export tax, so a Gas planet never makes a profit. The order book
 *  is endless but for what `over` says. */
export const marketWith = (over: Record<number, Partial<PiPrice>> = {}): PiMarketData => marketData(withPrices(PRODUCTS,
  Object.fromEntries(Object.entries(PRICES).map(([id, price]) => [id, { buyVolume: 1e12, sellVolume: 1e12, ...price, ...over[Number(id)] }]))));
export const market = marketWith();

export const BARREN_TYPE = 2016;
export const TEMPERATE = 11;
export const GAS = 13;
/** `market` with the buildings of its planet types, and three of the game's own to put factories on. */
export const templateMarket: PiMarketData = {
  ...market,
  planetTypes: [
    { typeId: TEMPERATE, name: "Temperate" }, { typeId: GAS, name: "Gas" }, { typeId: BARREN_TYPE, name: "Barren" },
    { typeId: PLANET_AB, name: "Lava" }, { typeId: PLANET_C, name: "Ice" },
  ],
  buildings: Object.fromEntries([TEMPERATE, GAS, BARREN_TYPE, PLANET_AB, PLANET_C].map((planet) => {
    const [ecu, basic, advanced, storage, launchpad] = [1, 2, 3, 4, 5].map((n) => planet * 10 + n) as [number, number, number, number, number];
    return [planet, { ecu, basic, advanced, storage, launchpad, hightech: planet === TEMPERATE || planet === BARREN_TYPE ? planet * 10 + 6 : null }];
  })),
};

/** A clipboard that takes everything; the environment has none of its own. */
export function stubClipboard() {
  const writeText = vi.fn(async (_text: string) => {});
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  return writeText;
}
/** The template written last. */
export const lastTemplate = (writeText: ReturnType<typeof stubClipboard>) =>
  JSON.parse(writeText.mock.lastCall![0]) as { Cmt: string; CmdCtrLv: number; Pln: number; P: { T: number; H: number }[] };
export const copyButton = (row: HTMLElement) => within(row).getByRole("button", { name: /^Copy template: / });

const near = (id: number, name: string, types: number[], over: Partial<PiSystem>): PiSystem => ({ ...lowsecSystem(id, types), name, ...over });
/** By score: Rich (three Barren), Middle (two), Poor (one), Dry (no profit at all). Remote is out of the default range. */
export const systems: PiSystem[] = [
  near(3, "Poor", [PLANET_AB], { security: 0.44, jumps: 3, lowsecJumps: 1 }),
  near(4, "Dry", [PLANET_C], { security: 0.1, jumps: 4, lowsecJumps: 2 }),
  near(2, "Middle", [PLANET_AB, PLANET_AB], { security: 0.2, jumps: 5, lowsecJumps: 3 }),
  near(1, "Rich", [PLANET_AB, PLANET_C, PLANET_AB, PLANET_AB], { security: 0.3, jumps: 6, lowsecJumps: 2 }),
  near(5, "Remote", Array<number>(5).fill(PLANET_AB), { jumps: 9, lowsecJumps: 5 }),
];

/** Each page load is later than the one before, so no test sees another's edits as its own. */
let pages = 0;

export function show({ map = systems, observations = NO_OBSERVATIONS, data = market, characters = [plannerCharacter(1, "Alice")], coloniesPerDay = null, savedSettings = null, loadedAt = ++pages }: {
  map?: PiSystem[];
  observations?: PiObservations;
  data?: PiMarketData;
  characters?: PlannerCharacter[];
  coloniesPerDay?: ColoniesTotal | null;
  savedSettings?: PlannerSettings | null;
  loadedAt?: number;
} = {}) {
  return render(<PiPlanner market={data} characters={characters} systems={map} observations={observations} coloniesPerDay={coloniesPerDay} savedSettings={savedSettings} loadedAt={loadedAt} />);
}

export const where = () => screen.getByRole("table", { name: "Where" });
export const bodyRows = (table: HTMLElement) => within(table).getAllByRole("row").slice(1);
export const nameOfRow = (row: HTMLElement) => row.querySelector(".pi-row-button")!.textContent;
export const names = () => bodyRows(where()).map(nameOfRow);
export const systemRow = (name: string) => bodyRows(where()).find((r) => nameOfRow(r) === name)!;
export const cell = (row: HTMLElement, label: string) => row.querySelector(`[data-label="${label}"]`)!.textContent;

/** `fetch` as the settings endpoint takes it: keeps each body in order and answers with `answer`. */
export function stubSettings(answer: () => Promise<Response> = async () => Response.json({})) {
  const bodies: (PlannerSettings | null)[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    if (url !== "/api/pi/settings") throw new Error(`unexpected request: ${url}`);
    bodies.push(JSON.parse(String(init.body)) as PlannerSettings | null);
    return answer();
  });
  vi.stubGlobal("fetch", fetch);
  /** Lets the queued saves go out. */
  const settle = () => act(() => new Promise<void>((done) => { setTimeout(done, 0); }));
  /** What the last save carried. */
  const saved = async () => {
    await settle();
    return bodies.at(-1) as PlannerSettings;
  };
  return { bodies, settle, saved };
}

/** `fetch` as the endpoint answers it: keeps each write and returns everything kept. */
export function stubEndpoint() {
  let kept = NO_OBSERVATIONS;
  const fetch = vi.fn(async (_url: string, init: RequestInit) => {
    const w = JSON.parse(String(init.body)) as ObservationWrite;
    const { planetId } = w;
    kept = w.kind === "planet"
      ? { ...kept, planets: [...kept.planets.filter((p) => p.planetId !== planetId), ...(w.value ? [{ planetId, ...w.value }] : [])] }
      : {
        ...kept,
        resources: [
          ...kept.resources.filter((r) => r.planetId !== planetId || r.typeId !== w.typeId),
          ...(w.value ? [{ planetId, typeId: w.typeId, ...w.value }] : []),
        ],
      };
    return Response.json(kept);
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
export const bodyOf = (fetch: ReturnType<typeof stubEndpoint>, call = 0) => JSON.parse(String(fetch.mock.calls[call]![1].body)) as unknown;
