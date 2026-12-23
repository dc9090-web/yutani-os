# PI Planner, Stage B (Where, and the Plan) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Planner tab on `/pi` shortlists low-sec systems near Jita, takes the owner's in-game observations per planet, and assigns a setup to each of the selected characters' planet slots with totals and warnings.

**Architecture:** Routing, observation conversion, per-planet economics, system scores and the plan are pure TypeScript under `src/lib/pi/planner/`, run in the browser on one data object the server loads (systems within 12 jumps with planets and route figures, and stored observations). Observations live in two Postgres tables behind one small endpoint.

**Tech Stack:** Next.js server components and route handlers, TypeScript, Postgres (`pg`), vitest + happy-dom + Testing Library, the app's CSS in `src/app/globals.css`.

**Spec:** `docs/superpowers/specs/2026-12-23-pi-planner-design.md` — read it before any task. This plan covers its Stage B: "Settings" (Factory inputs, Search within, Market share cap), "3. Systems", "4. The plan" and their parts of "5. The page" and "Testing". Stage A (the model, setups table, chains table) is live and is the base this builds on.

## Global Constraints

- A setup, chain or plan candidate whose profit needs a price or a book volume that is missing is left out and counted in a warning, never computed with zero or treated as unlimited.
- Every figure that rests on the assumed extraction rate or an assumed customs tax is marked as such in data (`assumptions`) and on screen; a planet with observations uses them and loses the mark only for the figures they cover.
- The plan never puts two of the owner's characters on the same low-sec planet, and never fills a slot with a setup that loses money.
- The market share cap is per product, per reset, across the whole plan, on the side of the book the spec's table names.
- Everything under `src/lib/pi/planner/` is pure and client-safe: no imports from `src/lib/db/`, `src/lib/pages/`, `src/lib/config.ts` or Node built-ins.
- Figures are per day unless named otherwise; hauling, working capital and the cap are per reset; a month is 30 days. Rates are fractions in code, percentages on screen.
- Low-sec means `secClass(status) === "sec-low"` from `src/lib/view/format.ts`. Jita is solar system `30000142`.
- Web only: nothing under `android/` or `src/app/api/v1/` changes. The Market tab and Stage A's two tables keep working unchanged; their tests stay green without edits other than new required fields in fixtures.
- Imports use the `.js` suffix. DB tests use `tests/db/helpers.ts` against `eve_test`.
- Before each commit: `npm run typecheck` and `npm test` pass.
- Commit messages: a plain sentence in the repo's style, ending with the session's `Co-Authored-By` line.

## Review Focus

1. **An observation with nonsense values** (0 heads, a negative rate, a tax of 250%, text, a planet id that does not exist, a resource that planet type does not yield) — the endpoint answers 400 and stores nothing; the field keeps the last valid value and sets `aria-invalid`. Tests in Task 2 and Task 6.
2. **Stored settings naming a system that is no longer offered** (search distance lowered, id not low-sec, id unknown) — that id is ignored; with none left the top-scored system is used; the page never throws. Tests in Task 3 and Task 6.
3. **A product priced but with no units on the book side the cap needs** (`sellVolume`/`buyVolume` null or 0) — it cannot take any share, so candidates needing it are left out and the plan's warnings name it. Test in Task 4.
4. **No low-sec system within the search distance** (the nearest is 3 jumps from Jita; the setting allows 1) — Systems says none within N jumps and how to widen it; the plan still fills factory slots and says extraction has nowhere to go. Tests in Task 3 and Task 4.
5. **More slots than planets** (four characters, 21 slots, one chosen system with 8 planets) — every planet has at most one colony, the remaining slots go to factories or stay empty, and the plan says extraction ran out and suggests adding a system. Test in Task 4.

---

### Task 1: Systems near Jita

**Files:**
- Create: `src/lib/pi/planner/map.ts`
- Modify: `src/lib/pi/types.ts`, `src/lib/db/pi.ts`, `src/lib/pages/pi.ts`
- Test: `tests/pi/planner/map.test.ts`, `tests/db/pi-systems.test.ts` (or the existing PI db test file), `tests/pages/pi.test.ts`

**Interfaces — produces:**

```ts
// types.ts
export interface PiSystemPlanet { id: number; typeId: number; /** 1-based celestial index. */ index: number }
export interface PiSystem {
  id: number; name: string; security: number;
  /** Stargate jumps from Jita on a shortest route. */
  jumps: number;
  /** Systems entered on that route that are not high-sec, the destination included. */
  lowsecJumps: number;
  /** Planets of the eight PI planet types, by index. */
  planets: PiSystemPlanet[];
}

// map.ts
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
): Map<number, RouteFigure>

// db/pi.ts
export async function getStargateEdges(): Promise<[number, number][]>
export async function getSystemRows(ids: number[]): Promise<{ id: number; name: string; security: number }[]>
export async function getPlanetRows(systemIds: number[]): Promise<{ id: number; systemId: number; typeId: number; index: number }[]>

// pages/pi.ts
/** Low-sec systems within MAX_SEARCH_JUMPS of Jita with their planets, nearest first, then by name.
 *  Empty when the map tables are empty. */
export async function loadPlannerSystems(): Promise<PiSystem[]>
```

- [ ] **Step 1: Failing tests for `routesFrom`** on a hand-built map: a line `A–B–C–D` with C and D low-sec gives D `{ jumps: 3, lowsecJumps: 2 }`; two equal-length routes to a system, one through a low-sec system and one all high-sec, give the smaller `lowsecJumps`; a system beyond `maxJumps` is absent; a gate listed in only one direction still connects both ways; a null-sec system counts as not high-sec; an origin with no edges gives an empty map.
- [ ] **Step 2: Run** `npx vitest run tests/pi/planner/map.test.ts` — fails, module missing.
- [ ] **Step 3: Implement `routesFrom`.** Layered BFS; within a layer relax `lowsecJumps` from every predecessor in the previous layer.
- [ ] **Step 4: Failing DB and loader tests.** Seed a few systems, gates and planets through the test helpers: `loadPlannerSystems()` returns only low-sec systems (a 0.44 system is low-sec; 0.45 rounds up and is high-sec, like 0.5 — `secClass` decides), with planets in index order, excludes planets whose type is not one of the eight PI planet types, and returns `[]` when `sde_stargates` is empty.
- [ ] **Step 5: Implement the three queries and the loader.** One query per table; the route is computed in TypeScript from all edges (about 14,000 rows).
- [ ] **Step 6: Run** `npm run typecheck && npm test` — pass.
- [ ] **Step 7: Commit** "PI planner: low-sec systems near Jita with route figures".

---

### Task 2: Observations — storage, conversion, endpoint

**Files:**
- Create: `src/lib/pi/planner/observations.ts`, `src/lib/db/pi-observations.ts`, `src/app/api/pi/observations/route.ts`
- Modify: `db/schema.sql`, `src/lib/pi/types.ts`, `src/lib/pages/pi.ts`, `README.md` (API list, if it has one)
- Test: `tests/pi/planner/observations.test.ts`, `tests/db/pi-observations.test.ts`, `tests/api/pi-observations-route.test.ts`

**Interfaces — produces:**

```sql
CREATE TABLE IF NOT EXISTS pi_planet_observations (
  planet_id   int PRIMARY KEY,
  customs_tax float8 NOT NULL CHECK (customs_tax >= 0 AND customs_tax <= 1),
  npc_office  boolean NOT NULL DEFAULT false,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pi_resource_observations (
  planet_id      int NOT NULL,
  type_id        int NOT NULL,
  units_per_hour float8 NOT NULL CHECK (units_per_hour > 0),
  heads          int NOT NULL CHECK (heads BETWEEN 1 AND 10),
  program_hours  float8 NOT NULL CHECK (program_hours >= 1 AND program_hours <= 336),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (planet_id, type_id)
);
```

```ts
// types.ts
export interface PlanetObservation { planetId: number; /** Fraction. */ customsTax: number; npcOffice: boolean }
export interface ResourceObservation { planetId: number; typeId: number; unitsPerHour: number; heads: number; programHours: number }
export interface PiObservations { planets: PlanetObservation[]; resources: ResourceObservation[] }

// observations.ts (pure)
/** Per head per hour at a 3-day program: unitsPerHour / heads / programFactor(programHours / 24). */
export function rateAtReference(o: Pick<ResourceObservation, "unitsPerHour" | "heads" | "programHours">): number
export type ObservationWrite =
  | { kind: "planet"; planetId: number; value: { customsTax: number; npcOffice: boolean } | null }
  | { kind: "resource"; planetId: number; typeId: number; value: { unitsPerHour: number; heads: number; programHours: number } | null };
/** Null for anything malformed or out of the table's ranges. `value: null` clears. An NPC office
 *  stores `customsTax` as LOWSEC_NPC_TAX whatever was sent. */
export function parseObservationWrite(body: unknown): ObservationWrite | null
export interface ObservationIndex { tax: ReadonlyMap<number, number>; /** key `${planetId}:${typeId}` → rate at a 3-day program */ rate: ReadonlyMap<string, number> }
export function indexObservations(o: PiObservations): ObservationIndex

// db/pi-observations.ts
export async function getObservations(): Promise<PiObservations>
export async function writeObservation(w: ObservationWrite): Promise<void>   // upsert, or delete when value is null
/** True when the planet exists, and for a resource write the planet's type yields that raw resource. */
export async function observationTargetExists(w: ObservationWrite): Promise<boolean>

// pages/pi.ts
export async function loadPiObservations(): Promise<PiObservations>
```

Endpoint: `PUT /api/pi/observations`, JSON body as `ObservationWrite`. 400 `{ error }` for a body `parseObservationWrite` rejects; 404 when `observationTargetExists` is false; otherwise 200 with `await getObservations()`. It is guarded like the app's other write routes (see `src/proxy.ts` and `src/app/api/tags/route.ts`); add no new auth mechanism.

- [ ] **Step 1: Failing tests for the pure functions.** `rateAtReference({ unitsPerHour: 17_570, heads: 5, programHours: 1 })` is about 1,556 (±1) — the owner's measured Uedama figure; `{ unitsPerHour: 520, heads: 2, programHours: 336 }` about 638 (±1); a 72-hour program returns units ÷ heads exactly. `parseObservationWrite` rejects: heads 0 and 11, a non-integer heads, units 0, a negative tax, tax 2.5, program 0.5 and 400 hours, a string where a number belongs, an unknown `kind`, a missing `planetId`; accepts `value: null`; forces 0.17 for an NPC office.
- [ ] **Step 2: Run** — fails. **Step 3: Implement** `observations.ts`.
- [ ] **Step 4: Failing DB tests:** write then read both kinds; writing again replaces; `value: null` deletes; `observationTargetExists` is false for an unknown planet and for a raw resource the planet's type does not yield.
- [ ] **Step 5: Add the tables to `db/schema.sql`** and implement `pi-observations.ts` and `loadPiObservations`.
- [ ] **Step 6: Failing route tests** in the style of `tests/api/tags-routes.test.ts`: 200 with the full set after a save and after a clear; 400 for a malformed body and for invalid JSON; 404 for an unknown planet; nothing stored on 400 and 404.
- [ ] **Step 7: Implement the route.** **Step 8: Run** `npm run typecheck && npm test`.
- [ ] **Step 9: Commit** "PI planner: store in-game observations per planet".

---

### Task 3: Per-planet economics and the system score

**Files:**
- Create: `src/lib/pi/planner/systems.ts`
- Modify: `src/lib/pi/planner/fit.ts`, `src/lib/pi/planner/setups.ts`, `src/lib/pi/planner/settings.ts`
- Test: `tests/pi/planner/systems.test.ts`, additions to `tests/pi/planner/fit.test.ts`, `setups.test.ts`, `settings.test.ts`

**Interfaces — consumes:** `PiSystem`, `PiSystemPlanet` (Task 1); `ObservationIndex` (Task 2); `Economics`, `SetupSpec`, `SetupResult`, `listSetups`, `evaluateSetup`, `economicsFor` (Stage A).

**Interfaces — produces:**

```ts
// fit.ts — the rate may differ per raw resource
export function fitExtraction(
  index: ProductIndex, productId: number, rawIds: ReadonlySet<number>,
  ratePerHeadHour: number | ((rawId: number) => number), ccLevel: number,
): Fit | null

// setups.ts
export interface Economics {
  /* …existing fields… */
  /** Observed rates per raw resource, per head per hour at the reset's program length. A raw
   *  resource listed here uses this in place of `rate`. */
  rateByRaw?: ReadonlyMap<number, number>;
}
// evaluateSetup: an extraction result keeps the "rate" assumption only if some raw it extracts
// (fit.headsByRaw) is missing from rateByRaw.

// settings.ts
export interface PlannerSettings { /* …existing… */ /** Chosen systems in order; empty = the top-scored one. At most 10. */ systemIds: number[] }

// systems.ts
export const SCORE_PLANETS = 5;
export interface PlannerContext {
  data: PiMarketData; index: ProductIndex; settings: PlannerSettings;
  seller: PlannerCharacter; owner: PlannerCharacter; obs: ObservationIndex;
}
/** Low-sec economics for one planet: its observed tax and rates where entered, the settings' otherwise.
 *  `assumed` lists "lowsecTax" only without an observed tax. */
export function planetEconomics(planet: PiSystemPlanet, ctx: PlannerContext): Economics
/** Every extraction setup that planet's type allows, evaluated with its economics, best profit first.
 *  Setups with a missing price are absent. */
export function extractionOptions(planet: PiSystemPlanet, ctx: PlannerContext): SetupResult[]
export interface PlanetBest { planet: PiSystemPlanet; best: SetupResult | null }
export interface SystemScore {
  system: PiSystem; planets: PlanetBest[];
  /** Sum of the SCORE_PLANETS highest positive best profits. */
  score: number;
  /** True when any figure in the score rests on an assumption. */
  assumed: boolean;
}
/** Systems within settings.maxJumps, by score (best first), then jumps, then name. */
export function scoreSystems(systems: PiSystem[], ctx: PlannerContext): SystemScore[]
/** settings.systemIds that are in `scored`, in the chosen order; when none is, the top-scored system; [] when `scored` is empty. */
export function chosenSystems(scored: SystemScore[], settings: PlannerSettings): SystemScore[]
```

- [ ] **Step 1: Failing tests.** `fitExtraction` with a function rate: a refined product from two raws at 1,500 and 3,000 puts fewer heads on the richer raw than the uniform 1,500 fit and yields at least as much; a number rate behaves exactly as before (existing tests untouched). `evaluateSetup`: with `rateByRaw` covering every extracted raw the result has no `"rate"` assumption; covering one of two, it keeps it. `parseSettings`: `systemIds` defaults to `[]`, drops non-ids, keeps order, truncates to 10, and a non-array becomes `[]`.
- [ ] **Step 2: Failing tests for `systems.ts`** on the fixtures in `tests/pi/planner/fixtures.ts` plus a hand-built system list: a planet with an observed tax of 3% earns more than the same type at the assumed 10% and has no `"lowsecTax"` assumption; an observed rate (converted with `programFactor(settings.resetDays)`) replaces the assumed one for that raw only; `scoreSystems` sums the best five planets, ignores planets whose best setup loses money, drops systems beyond `maxJumps`, and sets `assumed` false only when all five scored planets are fully observed; `chosenSystems` ignores an id not in range, falls back to the top-scored system, and returns `[]` when no system is in range (Review Focus 2 and 4).
- [ ] **Step 2b: Failing tests for the launchpad cap.** `fitExtraction` takes `resetHours` as a new last-but-one argument; one reset of output must fit in the planet's launchpads and storage (the fit may add storage or launchpads, or run fewer heads, whichever yields most). At 1,500 and 72 hours the fit is unchanged from Stage A; at 6,000 and 72 hours, and at 3,000 and 336 hours, `outputPerHour × resetHours × volume` is at most the capacity built. Remove Stage A's launchpad warning line from `SetupPanel` and its note, since the fit now guarantees it; update their tests.
- [ ] **Step 3: Run** — fails. **Step 4: Implement.** Thread the per-raw rate through `fitFor`; `planetEconomics` multiplies each observed 3-day rate by `programFactor(settings.resetDays)`.
- [ ] **Step 5: Run** `npm run typecheck && npm test`. **Step 6: Commit** "PI planner: score low-sec systems from per-planet figures".

---

### Task 4: The plan — inputs bought

**Files:**
- Create: `src/lib/pi/planner/plan.ts`
- Test: `tests/pi/planner/plan.test.ts`

**Interfaces — consumes:** `PlannerContext`, `SystemScore`, `extractionOptions`, `planetEconomics` (Task 3); `listSetups`, `evaluateSetup`, `economicsFor` (Stage A); `PlannerCharacter`.

**Interfaces — produces:**

```ts
export interface PlanSlot {
  characterId: number;
  result: SetupResult;
  /** null = any high-sec planet (Barren or Temperate when result.spec.needsHightechPlanet). */
  place: { systemId: number; planetId: number } | null;
  /** Own-extraction mode: the final product of the chain this slot belongs to. */
  chainProductId: number | null;
  /** ISK per day this slot adds to the plan. */
  profit: number;
}
export type PlanWarning =
  | { kind: "shareCap"; productId: number; side: "sold" | "bought" }
  | { kind: "noBook"; productId: number }
  | { kind: "missingPrice"; count: number }
  | { kind: "extractionFull"; unusedSlots: number }
  | { kind: "noSystem" }
  | { kind: "emptySlots"; count: number; reason: "nothingProfits" | "capReached" }
  | { kind: "sellsAndBuys"; productId: number }
  | { kind: "assumedRate"; slots: number }
  | { kind: "assumedTax"; slots: number };
export interface PlanTotals {
  profitPerDay: number; profitPerMonth: number; setupCost: number;
  haulInM3: number; haulOutM3: number; workingCapital: number;
}
export interface Plan {
  characters: { character: PlannerCharacter; slots: PlanSlot[]; empty: number }[];
  totals: PlanTotals;
  warnings: PlanWarning[];
}
export interface PlanInput {
  data: PiMarketData; index: ProductIndex; settings: PlannerSettings;
  /** The selected characters; each has `planets` slots. */
  characters: PlannerCharacter[];
  seller: PlannerCharacter; obs: ObservationIndex;
  /** The chosen systems, in order. */
  systems: PiSystem[];
}
/** Units of a product the whole plan may sell (or buy) in one reset: shareCap × the book side the
 *  spec's table names for the selling mode. Null when that side's volume is missing or zero. */
export function capUnits(product: PiProduct, settings: PlannerSettings, side: "sold" | "bought"): number | null
export function buildPlan(input: PlanInput): Plan     // this task: settings.inputs === "bought"
```

Rules the tests pin (spec "4. The plan", "Inputs bought"):

- Candidates: each factory setup for each character at that character's own command-centre level and high-sec tax; each extraction option for each planet of the chosen systems, evaluated at the level of the character who would own it.
- Order: highest profit per day first; ties by `spec.id`, then character name. Take a candidate only if the character has a free slot, the planet (extraction) has no colony yet, and its output sold and each input bought stay within `capUnits` for the plan so far (units per day × `resetDays`).
- An extraction candidate goes to the free character with the lowest Customs Code Expertise (the highest high-sec tax), then by name.
- Stop when no slot is free or no remaining candidate has profit above zero.
- Totals sum the slots; `profitPerMonth` is 30 × per day; `setupCost` sums `result.fit.cost`.
- Warnings: `shareCap` for each product a candidate was refused for; `noBook` for each product a profitable candidate was refused for because `capUnits` was null; `missingPrice` with the number of specs left out; `extractionFull` when extraction candidates remained profitable but every chosen planet was taken; `noSystem` when `systems` is empty; `emptySlots` with why; `sellsAndBuys` for a product the plan both sells and buys; `assumedRate` / `assumedTax` counting slots whose result carries those assumptions.

- [ ] **Step 1: Failing tests,** each on small fixtures built for the purpose (extend `tests/pi/planner/fixtures.ts`): the cap diverts the second planet to the next product, on the buy side of the book for Instant output and the sell side for Orders output, and on the opposite sides for inputs; a product with null volume on the needed side is refused with `noBook` (Review Focus 3); two characters never share a planet; with 21 slots and one 8-planet system, 8 extraction slots at most and `extractionFull` (Review Focus 5); `systems: []` gives `noSystem` and factory slots only (Review Focus 4); every candidate losing money gives all slots empty with `emptySlots: nothingProfits`; an extraction tie goes to the lowest Customs Code Expertise; totals equal the sums of the slots; the result is identical when the candidate list is shuffled (determinism); a character with `planets: 0` gets no slots.
- [ ] **Step 2: Run** — fails. **Step 3: Implement** the greedy loop. Evaluate each candidate once up front; the loop only filters.
- [ ] **Step 4: Run** `npm run typecheck && npm test`. **Step 5: Commit** "PI planner: assign a setup to every planet slot".

---

### Task 5: The plan — own extraction only

**Files:**
- Modify: `src/lib/pi/planner/plan.ts`, `src/lib/pi/planner/chains.ts` (only if a helper must be exported)
- Test: `tests/pi/planner/plan-own.test.ts`

**Interfaces — consumes:** `evaluateChains`, `ChainResult`, `ChainStage` (Stage A); everything in Task 4. **Produces:** `buildPlan` handles `settings.inputs === "own"`; no new exported names.

Rules the tests pin (spec "Own extraction only", with the lead's rulings where the spec is silent — record them in the code's header comment):

- A chain is offered only if every extraction stage's planet type has a free planet in the chosen systems. Evaluate chains on a copy of the market data whose raw products list only the planet types still free, and re-evaluate after each chain is placed.
- Placing a chain: one final factory planet. Each factory stage below it takes `ceil` of its fractional planets. Each extraction stage takes free planets of its type, best output first (each planet's own observed figures), until their combined output covers what the chain needs.
- **Ruling:** factory planets run only what the chain needs; extraction planets always run in full, and what they make beyond the chain's need is sold in Jita, paying export tax and market fees.
- Chain profit per day = final product revenue + surplus revenue − every planet's export tax − import tax on what each factory planet takes in (at its owner's high-sec rate) − market fees on all revenue. Nothing is bought.
- **Ruling:** a chain's profit is split evenly across its slots for `PlanSlot.profit`; `chainProductId` names the chain. `result` holds the slot's stand-alone setup figures (buildings, hauling, cost).
- Factory slots go to the free characters with the highest Customs Code Expertise; extraction slots to the lowest; ties by name.
- Take chains by profit per planet (after whole-planet rounding), best first, while one fits the free slots, the free planets and the cap (final product and surplus, sold side). Then fill what is left with single extraction setups as in Task 4, or leave slots empty.
- `workingCapital` is 0 for chain slots.

- [ ] **Step 1: Failing tests:** a refined chain on a two-type system takes whole planets and reports the surplus as sold (profit matches a hand calculation written out in the test); a chain whose extraction type has no free planet is not offered; the second copy of a chain is refused by the cap and the next product is taken; leftover slots get single extraction setups; with no chain profitable the result equals Task 4's extraction-only assignment; no planet holds two colonies; totals have zero working capital for chain slots.
- [ ] **Step 2: Run** — fails. **Step 3: Implement.** **Step 4: Run** `npm run typecheck && npm test`.
- [ ] **Step 5: Commit** "PI planner: plan whole chains when nothing is bought".

---

### Task 6: The page — systems and observations

**Files:**
- Create: `src/app/pi/SystemsTable.tsx`, `src/app/pi/SystemPlanets.tsx`, `src/app/pi/ObservationFields.tsx`
- Modify: `src/app/pi/page.tsx`, `src/app/pi/PiPlanner.tsx`, `src/app/pi/PlannerSettingsBar.tsx`, `src/lib/pi/planner/view.ts`, `src/app/globals.css`
- Test: `tests/components/pi/SystemsTable.test.tsx`, `SystemPlanets.test.tsx`, `ObservationFields.test.tsx`, additions to the `PiPlanner` and `PlannerSettingsBar` tests

**Interfaces — consumes:** `loadPlannerSystems`, `loadPiObservations`, `PUT /api/pi/observations`, `scoreSystems`, `chosenSystems`, `extractionOptions`, `indexObservations`.

Behaviour:

- `page.tsx` loads systems and observations beside the existing data and passes them to `PiPlanner`, which holds the observations in state and replaces them with each successful save's response.
- The settings bar gains **Search within** (1–12 jumps); it validates like the other fields.
- **Where** section, under "Make it all yourself": a real table — System, Security (the app's security colouring), Jumps, Low-sec jumps, Planets (counts by type, e.g. "Barren 3 · Gas 2"), Score per day — sortable on the numeric columns, top rows with "Show all". A score that rests on assumptions carries the same mark the setups table uses. Each row has a checkbox "Use"; checked systems are `settings.systemIds` in the order ticked (max 10). With none ticked, the top-scored row is shown as in use.
- With no system in range: "No low-sec system within N jumps of Jita. The nearest is M jumps away." (M from the loaded data; omit that sentence if none within 12.)
- Selecting a system (click or Enter on its name) lists its planets below the table: name (`<system> <roman index>`), type, the best extraction setup and its profit per day (a dash when none profits), and the observation fields.
- Observation fields per planet: **Customs tax %** and an **NPC office** checkbox (ticking it shows 17% and disables the field); per raw resource that planet type yields, **Units per hour**, **Heads** (1–10), **Program** (hours, 1–336) in one row, saved together when all three are valid, cleared together when the units field is emptied. Saves happen on blur or Enter, not per keystroke. While saving the row is `aria-busy`; on failure the row shows "Could not save" with the reason, keeps what was typed, and the planner keeps using the last stored value. Invalid input sets `aria-invalid` and is not sent.
- A planet with observations shows the derived figure: "= 1,556 per head per hour at a 3-day program".
- Phone width: the systems table and planet list follow the same stacked layout as the setups table.

- [ ] **Step 1: Failing component tests:** the table lists scored systems in order and sorts; ticking two systems stores their ids in order and unticking removes one; the top-scored row reads as in use when none is ticked; the empty-range message (Review Focus 4); a stored `systemIds` entry not in range is ignored (Review Focus 2); selecting a system lists its planets; entering a tax and blurring calls `fetch` once with the right body and the planet's profit changes after the response; emptying it sends `value: null`; three resource fields save only when all are valid; `0` heads sets `aria-invalid` and sends nothing (Review Focus 1); a rejected save shows the error and leaves the figures unchanged; the NPC checkbox sends `npcOffice: true`.
- [ ] **Step 2: Run** — fails. **Step 3: Implement.** **Step 4: Run** `npm run typecheck && npm test && npm run build`.
- [ ] **Step 5: Look at it** in a production build with a database that has the SDE fixture or real data, at 1440 px and 390 px; attach the two screenshots' paths to the report.
- [ ] **Step 6: Commit** "PI planner: shortlist systems and record what the planets show in-game".

---

### Task 7: The page — the plan

**Files:**
- Create: `src/app/pi/PlanSection.tsx`
- Modify: `src/app/pi/PiPlanner.tsx`, `src/app/pi/PlannerSettingsBar.tsx`, `src/lib/pi/planner/view.ts`, `src/app/globals.css`, `README.md`
- Test: `tests/components/pi/PlanSection.test.tsx`, additions to the `PiPlanner` and `PlannerSettingsBar` tests

**Interfaces — consumes:** `buildPlan`, `Plan`, `PlanWarning` (Tasks 4–5); `chosenSystems` (Task 3); `SetupPanel` (Stage A).

Behaviour:

- The settings bar gains **Factory inputs** (Bought in Jita / Own extraction only) and **Market share cap %** (0.1–100).
- **The plan** section, last on the tab. A heading line with the totals: profit per day and per month, one-off setup cost, hauling in and out per reset, working capital. Then one block per selected character: name, slots used of slots allowed, and a table of its planets — Setup (kind and product), Where (`<system> <roman>` or "Any high-sec planet" / "Any high-sec Barren or Temperate planet"), Profit per day, Hauling per reset — with empty slots listed as "Empty". Assumption marks as elsewhere. Chain slots (own mode) show "part of <product> chain" and the note that a chain's profit is shared evenly across its planets.
- Clicking a slot's row opens the same `SetupPanel` as the setups table, for that slot's result.
- Warnings as a list under the totals, one plain sentence each, naming products: e.g. "Coolant: the plan stops at 5% of what is on the market per reset." "8 planets rest on the assumed extraction rate." "3 slots are empty: nothing else makes a profit." "No low-sec system chosen: extraction has nowhere to go." "Extraction ran out of planets with 4 slots left. Add a system under Where."
- With no characters selected the section says so, as the tables do.
- README: the Planner section describes Where and The plan.

- [ ] **Step 1: Failing tests:** totals equal the sum of the rows shown; each `PlanWarning` kind renders its sentence with the product's name; empty slots are listed; switching Factory inputs or the cap re-renders a different plan; a slot row opens the panel with that result and Escape returns focus to the row; own-mode slots show the chain note; no characters selected shows the message; an invalid cap keeps the last valid setting and sets `aria-invalid`.
- [ ] **Step 2: Run** — fails. **Step 3: Implement.** **Step 4: Run** `npm run typecheck && npm test && npm run build`.
- [ ] **Step 5: Look at it** at 1440 px and 390 px in a production build; attach the screenshots' paths to the report.
- [ ] **Step 6: Commit** "PI planner: show the plan for every planet with its totals and warnings".
