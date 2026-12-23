# PI Colonies Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Store each character's PI colonies from ESI, show them on the Colonies tab of `/pi` with timers and an ISK-a-day estimate, and feed their measured extraction rates to the planner.

**Architecture:** A `planets` character job writes three tables. A pure, client-safe model under `src/lib/pi/colonies/` turns stored pins into program totals, a per-colony flow, an attention time, a value and planner readings. A loader in `src/lib/pages/pi.ts` joins game data names. A client component renders the tab and ticks each minute.

**Tech Stack:** Next.js server and client components, TypeScript with `.js` import suffixes, Postgres via `pg`, vitest with happy-dom and Testing Library, CSS in `src/app/globals.css` with `pi-` classes.

**Spec:** `docs/superpowers/specs/2026-12-24-pi-colonies-design.md`

## Global Constraints

- Pages never call ESI. Only the job does.
- Everything under `src/lib/pi/colonies/` is pure and client-safe: no `pg`, no `Date.now()` inside a function (the moment is a parameter, in milliseconds), type-only imports from server modules.
- Scope constant: `PLANETS_SCOPE` from `src/lib/auth/sso.ts`. Do not write the scope string again.
- Pin kinds by game-data group: 1027 `command`, 1028 `factory`, 1029 `storage`, 1030 `launchpad`, 1063 `extractor`, anything else `other`.
- Extractor constants: decay `DECAY_PER_QUARTER_HOUR` (0.012, already in `planner/rules.ts`), noise 0.8, quarter hour 900 s.
- `cycle_time` from ESI under 900 is minutes and is stored × 60.
- A missing value is shown as a dash (`—`), never as zero. Money uses `piMoney`, units `piUnits`.
- Value is exports at Jita buy minus imports at Jita sell, and every place it appears says "before customs tax and fees".
- User-facing text: sentence case, plain words, no "ESI", "pin" or "sync" on the page ("EVE", "building", "checked").
- No new npm dependency. No Android change.
- Tests: `npm test -- <path>` for one file; `npm run typecheck`; the whole suite before the last commit of a task.

## Review Focus

- **`cycle_time` in minutes.** A pin with `cycle_time: 30` must be stored as 1800. Test in Task 1.
- **A pin missing optional fields** (extractor with no `extractor_details`, no `expiry_time`; factory with no schematic). Stored with nulls (Task 1); the model treats the extractor as "no program" and never divides by zero (Task 2).
- **A character with zero colonies.** The check time is still recorded (Task 1) and the tab shows the empty card with that character's line (Task 4).
- **A colony on a planet or with a schematic the game data does not have.** The loader falls back to `Planet <id>`; the flow leaves the factory out and reports it as unknown (Tasks 2, 3).
- **A program shorter than one cycle.** Zero cycles: total 0, no reading, no NaN (Task 2).

---

### Task 1: Storage and the `planets` job

**Files:**
- Modify: `db/schema.sql`, `tests/db/helpers.ts` (add the three tables to the TRUNCATE), `tests/db/schema.test.ts` (if it lists tables)
- Create: `src/lib/db/pi-colonies.ts`, `src/worker/jobs/planets.ts`, `tests/db/pi-colonies.test.ts`, `tests/worker/planets.test.ts`, `tests/fixtures/esi/planets.json`, `tests/fixtures/esi/planet-detail.json`
- Modify: `src/worker/jobs/index.ts`, `tests/worker/registration.test.ts`, `README.md` (job count and list: fourteen jobs, nine per character, `planets` 30 min)

**Interfaces:**
- Produces, in `src/lib/db/pi-colonies.ts`:

```ts
export interface ColonyPinRow {
  pinId: number; typeId: number;
  schematicId: number | null; productTypeId: number | null;
  qtyPerCycle: number | null; cycleSeconds: number | null; heads: number | null;
  installTime: Date | null; expiryTime: Date | null; lastCycleStart: Date | null;
  contents: { typeId: number; amount: number }[];
}
export interface ColonyRow {
  characterId: number; planetId: number; solarSystemId: number; planetType: string;
  upgradeLevel: number; lastUpdate: Date; pins: ColonyPinRow[];
}
export type ColonyWrite = Omit<ColonyRow, "characterId">;
/** Replaces every colony and pin of the character in one transaction and stamps the check. Returns rows written. */
export async function replaceColonies(characterId: number, colonies: ColonyWrite[]): Promise<number>;
/** Every stored colony with its pins, by character id, then planet id; pins by pin id. */
export async function getColonies(): Promise<ColonyRow[]>;
/** character id → when the job last read their colonies. */
export async function getColonyChecks(): Promise<Map<number, Date>>;
```

- Produces, in `src/worker/jobs/planets.ts`: `PLANETS_INTERVAL_MS = 30 * 60 * 1000`, `PLANETS_RETRY_MS = 15 * 60 * 1000`, `createPlanetsJob(deps: { getCharacter; replaceColonies }): CharacterSyncJob`, `planetsJob`. Follow `clones.ts` for shape, deps and scope check.

**Schema** (append after the `pi_resource_observations` block):

```sql
CREATE TABLE IF NOT EXISTS pi_colonies (
  character_id    bigint NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  planet_id       int NOT NULL,
  solar_system_id int NOT NULL,
  planet_type     text NOT NULL,
  upgrade_level   int NOT NULL,
  last_update     timestamptz NOT NULL,
  PRIMARY KEY (character_id, planet_id)
);
CREATE TABLE IF NOT EXISTS pi_colony_pins (
  character_id     bigint NOT NULL,
  planet_id        int NOT NULL,
  pin_id           bigint NOT NULL,
  type_id          int NOT NULL,
  schematic_id     int,
  product_type_id  int,
  qty_per_cycle    int,
  cycle_seconds    int,
  heads            int,
  install_time     timestamptz,
  expiry_time      timestamptz,
  last_cycle_start timestamptz,
  contents         jsonb NOT NULL DEFAULT '[]',
  PRIMARY KEY (character_id, planet_id, pin_id),
  FOREIGN KEY (character_id, planet_id) REFERENCES pi_colonies ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS pi_colony_checks (
  character_id bigint PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  checked_at   timestamptz NOT NULL
);
```

- [ ] **Step 1: Fixtures.** `planets.json`: two colonies (one `barren`, one `gas`). `planet-detail.json`: a command center, one extractor control unit with `extractor_details` (`product_type_id`, `qty_per_cycle: 1200`, `cycle_time: 7200`, three heads), `install_time`, `expiry_time`, a factory with `schematic_id`, a factory with only `factory_details.schematic_id`, a launchpad with two `contents` entries, and an extractor control unit with no `extractor_details`. Shapes from `src/lib/esi/types.gen.ts` (`CharactersCharacterIdPlanetsGet`, `CharactersCharacterIdPlanetsPlanetIdGet`).
- [ ] **Step 2: Failing storage tests** in `tests/db/pi-colonies.test.ts`: write then read round-trips every field including `contents` and null optionals; a second `replaceColonies` with one colony removes the other and its pins; `replaceColonies(id, [])` leaves no colonies and `getColonyChecks()` has the character; deleting the character removes all three tables' rows; another character's colonies are untouched by a replace.
- [ ] **Step 3: Implement** `pi-colonies.ts` (transaction as in `character-clones.ts`; `bigint` columns come back as strings and are converted with `Number`). Run the tests: pass.
- [ ] **Step 4: Failing job tests** in `tests/worker/planets.test.ts` (harness as in `clones.test.ts`): interval and retry constants; without the scope it makes no request, writes nothing and returns 0; it requests `/characters/{id}/planets` then one `/characters/{id}/planets/{planet_id}` per colony; the write carries list fields and mapped pins; `cycle_time: 30` is written as `cycleSeconds: 1800` and `7200` stays `7200`; heads is the length of `heads`; a factory with only `factory_details.schematic_id` gets that schematic; the extractor with no details has null product, quantity, cycle and heads; an empty list writes `[]` (so the check is stamped); an ESI error on a detail request rejects and writes nothing.
- [ ] **Step 5: Implement** the job, register it last in `ALL_JOBS`, update the registration test (nine character jobs, `planets` at 30 minutes) and the README. Run: `npm test -- tests/worker tests/db/pi-colonies.test.ts tests/db/schema.test.ts` and `npm run typecheck`: pass.
- [ ] **Step 6: Whole suite, then commit** `PI colonies: store each character's colonies from EVE`.

---

### Task 2: The colony model

**Files:**
- Create: `src/lib/pi/colonies/types.ts`, `program.ts`, `flow.ts`, `status.ts`, `value.ts`, `readings.ts`
- Modify: `src/lib/pi/types.ts` (`ResourceObservation` gains `colony?: { characterName: string }`)
- Test: `tests/pi/colonies/program.test.ts`, `flow.test.ts`, `status.test.ts`, `value.test.ts`, `readings.test.ts`

**Interfaces:**
- Consumes: `PiProduct`, `PiRecipe`, `ResourceObservation` from `src/lib/pi/types.ts`; `MIN_PROGRAM_HOURS`, `MAX_PROGRAM_HOURS`, `DECAY_PER_QUARTER_HOUR` from `planner/rules.ts`.
- Produces:

```ts
// types.ts
export interface ColonyExtractor {
  /** null fields together mean "no program". */
  productTypeId: number | null; heads: number;
  qtyPerCycle: number | null; cycleSeconds: number | null;
  installAt: string | null; expiryAt: string | null;   // ISO
}
export interface ColonyFactoryGroup { /** null: the schematic is not in the game data. */ outputTypeId: number | null; count: number }
export interface Colony {
  characterId: number; characterName: string;
  planetId: number; planetName: string; planetType: string;
  systemId: number; systemName: string; security: number | null;
  ccLevel: number; lastUpdate: string;
  extractors: ColonyExtractor[]; factories: ColonyFactoryGroup[];
  /** Summed over every building's contents. */
  stock: { typeId: number; amount: number }[];
}
export interface ColonyCharacter { id: number; name: string; planets: number; hasScope: boolean; checkedAt: string | null }
export interface PiColoniesData { characters: ColonyCharacter[]; colonies: Colony[] }

// program.ts
export const NOISE = 0.8;
export interface Program { productTypeId: number; heads: number; qtyPerCycle: number; cycleSeconds: number; installMs: number; expiryMs: number }
/** The extractor's program, or null when it has none (any of product, quantity, cycle, install, expiry missing, or expiry ≤ install). */
export function programOf(e: ColonyExtractor): Program | null;
export function cycleOutputs(qtyPerCycle: number, cycleSeconds: number, programSeconds: number): number[];
export function programTotal(p: Program): number;
/** Units paid out by `atMs`: the cycles finished by then, none before install, all after expiry. */
export function extractedBy(p: Program, atMs: number): number;
/** Average units an hour over the whole program; 0 for a program of no cycles. */
export function programRate(p: Program): number;
export const isRunning = (p: Program, atMs: number): boolean => p.installMs <= atMs && atMs < p.expiryMs;

// flow.ts
export type RecipeIndex = ReadonlyMap<number, Pick<PiProduct, "typeId" | "tier" | "recipe">>;
export interface FlowLine { typeId: number; perDay: number }
export interface FactoryFlow { outputTypeId: number; count: number; /** 0..1 of full rate */ share: number }
export interface ImportLine extends FlowLine { stock: number; /** ms */ runsOutMs: number }
export interface ColonyFlow { exports: FlowLine[]; imports: ImportLine[]; factories: FactoryFlow[]; unknownFactories: number }
export function colonyFlow(colony: Colony, index: RecipeIndex, atMs: number): ColonyFlow;

// status.ts
export type AttentionState = "expired" | "soon" | "ok" | "idle";
export type AttentionReason = "extractor" | "noProgram" | "inputs" | "idle";
export interface Attention { state: AttentionState; reason: AttentionReason; /** null for idle */ atMs: number | null }
export const SOON_MS = 24 * 60 * 60 * 1000;
export function colonyAttention(colony: Colony, flow: ColonyFlow, atMs: number): Attention;
/** Soonest first; idle last; ties by character name, then planet name. */
export function byAttention<T extends { attention: Attention; colony: Colony }>(a: T, b: T): number;

// value.ts
export type PriceIndex = ReadonlyMap<number, { buy: number | null; sell: number | null }>;
export interface ColonyValue { exportsIsk: number; importsIsk: number; perDay: number; unpriced: number[] }
export function colonyValue(flow: ColonyFlow, prices: PriceIndex): ColonyValue;

// readings.ts
export function colonyReadings(colonies: Colony[]): ResourceObservation[];
```

Rules are the spec's "The model" section, word for word. Points the signatures do not settle:
- `cycleOutputs`: `Math.floor` each output; `cycles = Math.floor(programSeconds / cycleSeconds)`.
- `colonyFlow`: "made here" includes a programmed extractor that is not running. Factory groups in ascending tier of their output, then type id. `runsOutMs = Date.parse(lastUpdate) + stock / perDay × 86 400 000`. An export or import with `perDay` 0 is left out. Lines sorted by type id.
- `colonyAttention`: an extractor with no program gives `noProgram` at `atMs` (state `expired`). The earliest moment wins; on a tie `noProgram`, then `extractor`, then `inputs`. `expired` when `at ≤ atMs`, `soon` when within `SOON_MS`.
- `colonyValue`: an export with no buy price, or an import with no sell price, adds nothing and its type id is in `unpriced` (sorted, no repeats).
- `colonyReadings`: one reading per planet and resource. Programs with `heads ≥ 1` and `programRate > 0` only. Within one character, sum units an hour and heads; the summed heads are not capped, since `rateAtReference` only divides by them. Between characters, the one with the latest `installMs` wins. `programHours` is the longest of that character's programs on it, clamped to `MIN_PROGRAM_HOURS..MAX_PROGRAM_HOURS`. `colony.characterName` set. Sorted by planet id, then type id.

- [ ] **Step 1: Failing `program.test.ts`:** the spec's two reference programs exactly (lengths 95 and 36, the listed first and last values, totals 789314 and 170973, `programRate` 2374.625 for the second); `cycleOutputs(1200, 7200, 7000)` is `[]` and its rate 0; `extractedBy` is 0 before install, the first cycle's 9160 just after one cycle, the total at and after expiry; `programOf` is null for each missing field and for expiry before install; `isRunning` at install (true) and at expiry (false).
- [ ] **Step 2: Implement `types.ts` and `program.ts`.** Run: pass.
- [ ] **Step 3: Failing `flow.test.ts`** with a small recipe index (raw R → P1 A: 3000 R → 20 A per 1800 s; P1 A + P1 B → P2 C: 40 + 40 → 5 per 3600 s): an extraction planet with one running extractor and too few factories exports the surplus raw and the P1; too many factories run at a share below 1 equal to supply ÷ demand; an expired extractor starves its factories (share 0, no exports, no imports); a factory planet with no extractor imports both P1s, runs at share 1 and its `runsOutMs` follows stock and `lastUpdate`; no stock runs out at `lastUpdate`; an unknown schematic counts in `unknownFactories` and nowhere else; a colony with nothing has empty lists.
- [ ] **Step 4: Implement `flow.ts`.** Run: pass.
- [ ] **Step 5: Failing `status.test.ts` and `value.test.ts`:** each state and reason, the tie order, `idle` with `atMs` null, `byAttention` ordering including idle last; value with full prices, with a missing buy price, with a missing sell price, and `perDay = exportsIsk − importsIsk`.
- [ ] **Step 6: Implement `status.ts` and `value.ts`.** Run: pass.
- [ ] **Step 7: Failing `readings.test.ts`:** one extractor gives units an hour = `programRate`, its heads and hours; two extractors of one character on one resource sum; two characters on one planet, the later install wins; an expired program still gives a reading; no heads, no program or zero cycles gives none; a 400-hour program is clamped to 336; the result feeds `rateAtReference` without NaN.
- [ ] **Step 8: Implement `readings.ts`**, add `colony?` to `ResourceObservation`. Run `npm test -- tests/pi` and `npm run typecheck`: pass.
- [ ] **Step 9: Whole suite, then commit** `PI colonies: work out programs, flow, attention and value`.

---

### Task 3: The loader and the planner feed

**Files:**
- Modify: `src/lib/db/pi.ts` (two small queries), `src/lib/pages/pi.ts`, `src/app/pi/page.tsx`, `src/app/pi/PiPlanner.tsx`, `src/app/pi/PlanSection.tsx`, `src/app/pi/ObservationFields.tsx`, `src/app/globals.css` (only if the reading line needs a rule)
- Create: `src/lib/pi/colonies/total.ts`
- Test: `tests/pages/pi-colonies.test.ts`, `tests/pi/colonies/total.test.ts`, and `tests/components/pi/ObservationFields.test.tsx`, `tests/components/pi/PlanSection.test.tsx`

**Interfaces:**
- Consumes: Task 1's `getColonies`, `getColonyChecks`; Task 2's types, `colonyReadings`, `colonyFlow`, `colonyValue`.
- Produces:

```ts
// src/lib/db/pi.ts
/** type id → group id for the given types, unpublished ones included (command centers are). */
export async function getTypeGroups(typeIds: number[]): Promise<Map<number, number>>;
/** One planet by id: its system, type and celestial index. */
export async function getPlanetsById(ids: number[]): Promise<{ id: number; systemId: number; typeId: number; index: number }[]>;

// src/lib/pages/pi.ts
export async function loadPiColonies(): Promise<PiColoniesData>;
/** Typed readings plus the colonies' own; a colony reading replaces a typed one for the same planet and resource. */
export async function loadPiObservations(colonies?: Colony[]): Promise<PiObservations>;

// src/lib/pi/colonies/total.ts
/** Sum of every colony's `colonyValue(...).perDay` at `atMs`; null when there are no colonies. */
export function coloniesPerDay(colonies: Colony[], products: PiProduct[], atMs: number): number | null;
/** The two indexes the model needs, from the market's products. */
export function indexesOf(products: PiProduct[]): { recipes: RecipeIndex; prices: PriceIndex };
```

Loader rules:
- `characters`: every character from `listCharacters()` by name, with `planets` from `loadPlannerCharacters()` (Interplanetary Consolidation + 1), `hasScope` from `hasScope(c, PLANETS_SCOPE)`, `checkedAt` from `getColonyChecks()`.
- Each colony: `planetName` is `planetLabel(systemName, index)` when the planet is in `sde_planets`, else `Planet <id>`; move `planetLabel` from `src/app/pi/words.ts` to `src/lib/pi/format.ts` and re-export it from `words.ts` so existing imports keep working. `systemName` from `getSystemRows`, else `System <id>` with `security` null. `planetType` is ESI's word with a capital first letter.
- Pins by kind (Global Constraints). Extractor pins become `ColonyExtractor` (heads 0 when null). Factory pins are grouped by the output type of their schematic (`getPiSchematicRows`, the line with `isInput` false); a pin with no schematic or an unknown one goes to the group with `outputTypeId: null`. `stock` sums every pin's contents by type, sorted by type id.
- Colonies ordered by character name, then planet name.
- `page.tsx`: load colonies first, pass them to `loadPiObservations(colonies)`, and pass `coloniesPerDay(colonies, market.products, Date.now())` to `PiPlanner` as `coloniesPerDay`.

Planner changes:
- `PlanSection`: when `coloniesPerDay` is not null, one line under the plan's totals: `Your colonies now make about ${piMoney(value)} a day, before customs tax and fees.`
- `ObservationFields`: a resource whose reading has `colony` shows, in place of its three fields, `${grouped(Math.round(rateAtReference(reading)))} per head per hour at ${RATE_REFERENCE_DAYS} days · from ${colony.characterName}'s colony`. Its typed fields are not rendered, so nothing can be saved or cleared for it. Other resources of the planet are unchanged.
- `use-observations.ts` must keep a colony reading when a typed reading is saved or cleared for another row; check and add a test if its merge would drop the `colony` field.

- [ ] **Step 1: Failing loader tests** in `tests/pages/pi-colonies.test.ts` (database-backed, set up as `tests/pages/pi.test.ts`): characters carry slots, scope and check time; a colony gets its planet name, system, security and capitalised type; an unknown planet and system fall back; pins are classified and factories grouped with an unknown schematic under null; stock is summed across buildings; `loadPiObservations(colonies)` returns the typed readings plus a colony reading, and the colony one replaces a typed one on the same planet and resource while a typed one elsewhere stays.
- [ ] **Step 2: Implement** the two queries and the loader. Run: pass.
- [ ] **Step 3: Failing `total.test.ts`:** null for no colonies; the sum of two colonies' values; `indexesOf` maps recipe, tier, buy and sell.
- [ ] **Step 4: Implement `total.ts`.** Run: pass.
- [ ] **Step 5: Failing component tests:** `PlanSection` shows the colonies line with the formatted figure and omits it for null; `ObservationFields` shows the colony line and no inputs for that resource, and still shows inputs for another resource.
- [ ] **Step 6: Implement** the planner changes and wire `page.tsx`. Run `npm test -- tests/pages tests/pi tests/components/pi` and `npm run typecheck`: pass.
- [ ] **Step 7: Whole suite, `npm run build`, then commit** `PI colonies: load colonies and give the planner their measured rates`.

---

### Task 4: The Colonies tab

**Files:**
- Create: `src/app/pi/PiColonies.tsx`, `src/app/pi/ColonyPanel.tsx`, `src/app/pi/use-now.ts`, `src/app/pi/colony-words.ts`
- Modify: `src/app/pi/page.tsx` (replace the `Coming` card; remove `Coming` if nothing else uses it), `src/app/globals.css`, `README.md` (PI section: the Colonies tab)
- Test: `tests/components/pi/PiColonies.test.tsx`, `tests/components/pi/colony-words.test.ts`

**Interfaces:**
- Consumes: `PiColoniesData`, `Colony`; `colonyFlow`, `colonyAttention`, `byAttention`, `colonyValue`, `programOf`, `programTotal`, `programRate`, `extractedBy`; `indexesOf`; `usePanel`, `PanelShell`; `ScopeNotice`; `piMoney`, `piUnits`, `secClass`, `secText`, `relativeTime`, `stamp`.
- Produces:

```ts
// use-now.ts — the server's moment for the first paint, then the clock, re-read every 60 s.
export function useNow(initial: number): number;

// colony-words.ts
/** "Extractor ended 3 h ago" | "Extractor ends in 1 d 4 h" | "Inputs ran out 2 h ago" | "Inputs run out in 6 h" | "Extractor has no program" | "Nothing running" */
export function attentionText(a: Attention, nowMs: number): string;
/** "3 h", "1 d 4 h", "12 m"; never negative. */
export function spanText(ms: number): string;

// PiColonies.tsx
export function PiColonies(props: { data: PiColoniesData; market: PiMarketData; now: number }): JSX.Element;
```

Layout, top to bottom (spec "What the owner sees"):
1. `ScopeNotice` with the names of `data.characters` where `hasScope` is false.
2. Three figures in the page's existing figure style: `Colonies` `${used} of ${allowed}`; `Next` `${character} · ${planet} · ${attentionText}` or a dash when no colony needs anything; `Estimated a day` `piMoney(total)` with the sub-line `before customs tax and fees`, a dash with no colonies.
3. A line per character: name, `${used} of ${planets} colonies`, `checked ${relativeTime(checkedAt)}` (`not checked yet` for null).
4. The table (hidden with no colonies), rows by `byAttention`: Character, Planet (name and security with the existing security classes), Type, Level, Extracting (resource names, comma-separated, dash for none), Making (the colony's exports' names, dash for none), Needs you (`attentionText`, class `pi-attention-${state}`), ISK a day (`piMoney`, dash when the colony has no priced flow), Seen in game (`relativeTime(lastUpdate)`). The planet cell is a button that opens the panel, as the planner's rows do.
5. `ColonyPanel` in `PanelShell`: extractors (resource, heads, `piUnits` an hour, program total, percent extracted so far, end time with `stamp`; "No program" for one without); factories (`${count} × ${name}` and percent of full rate; `${n} with an unknown recipe`); imports (name, a day, stock, run-out); exports (name, a day, value at Jita buy); stock (name and amount) headed `Stock as of ${relativeTime(lastUpdate)}`; unpriced names when any.
6. The standing note: `EVE only updates a colony when you open that planet in game, so stock is as of "Seen in game". Extractor timers stay exact.`
7. With no colonies, a card: `No colonies yet. When a character sets one up in game, it appears here within about half an hour.`

Colours for `pi-attention-expired`, `-soon`, `-ok`, `-idle` reuse the design system's existing danger, warning, normal and muted text colours; add no new colour values.

- [ ] **Step 1: Failing `colony-words.test.ts`:** each sentence, past and future, and `spanText` at 12 minutes, 3 hours, 1 day 4 hours and a negative input.
- [ ] **Step 2: Implement `colony-words.ts` and `use-now.ts`.** Run: pass.
- [ ] **Step 3: Failing `PiColonies.test.tsx`** with two colonies (an extraction planet expiring in 5 hours, a factory planet whose inputs ran out) and one character without colonies: rows are in attention order; the three figures read as specified; the character lines show slots and check time; the scope notice names a character without the scope; a missing price gives a dash, not `0`; opening a planet shows its extractor's heads, end time and percent extracted, its imports with run-out and the stock heading; with `colonies: []` the table is absent and the empty card and the character lines are present; advancing fake timers by a minute past an expiry changes "ends in" to "ended".
- [ ] **Step 4: Implement** `PiColonies.tsx`, `ColonyPanel.tsx`, the CSS, and replace the tab in `page.tsx` (`<PiColonies data={colonies} market={market} now={Date.now()} />`). Run the tests and `npm run typecheck`: pass.
- [ ] **Step 5: Look at it.** Start a production build against the dev database with colonies inserted by hand (an extraction colony, a factory colony, one with an expired program), open `/pi` → Colonies at 1440 px and 390 px, and check the table, the panel and the empty state. Stop only the server you started, by its PID. Describe what you saw in the report.
- [ ] **Step 6: Whole suite, `npm run build`, README, then commit** `PI colonies: the Colonies tab with timers and what each planet makes`.
