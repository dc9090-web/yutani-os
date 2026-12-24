# PI in the Android App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A PI section in the Android app (Market, Planner, Colonies) that shows the site's own figures and the owner's own plan, offline.

**Architecture:** Planner settings move from the browser to a one-row table, so the server can compute the plan. The wording inside the PI React components moves into pure modules; pure view builders use it to make three `/api/v1/pi/*` resources of finished strings, which join the sync list under stamps of their own. The app decodes them and works out only what depends on the clock.

**Tech Stack:** TypeScript, Next.js, Postgres (`pg`), vitest + Testing Library; Kotlin Multiplatform, Compose, kotlinx.serialization.

**Spec:** `docs/superpowers/specs/2026-12-24-pi-android-design.md`

## Global Constraints

- TypeScript imports end in `.js`. No new dependency, on the site or in the app.
- Site checks: `npm run typecheck`, `npm test -- <file>`. Database tests use `eve_test` through `tests/db/helpers.ts`; the container is `compose.dev.yml`'s.
- App checks: `cd android && export JAVA_HOME=~/tools/jdk-21 ANDROID_HOME=~/Android/Sdk && ./gradlew :shared:jvmTest`, and `:androidApp:assembleDebug`.
- `API_VERSION` stays 1; the change is additive. The API reads only. Nothing here calls ESI.
- The app computes nothing the site computes. It shows the strings the API sends. The only exceptions are things that depend on the current time.
- Money, units and percentages come from `piMoney`, `piCellPrice`, `piUnits`, `piPercent`, `isk`, `grouped`. A missing price is `—`.
- What the PI page shows today does not change, except the new "Settings not saved" notice.
- No Android-only API in `commonMain`. No sideways scroll inside the PI screens.
- The planner view is built for the sync list only when its stamp moves. Nothing new is kept in memory on the server except tags.
- Phone wording for the settings: `Change these on the site`. Version `0.2.0`, versionCode `6`.
- Commit messages are plain sentences, like `PI templates: the copy result is announced`.

## Review Focus

- **An extractor that ends between the sync and the viewing.** The phone, with no connection, moves the colony to "ended", puts it first, and drops its ISK a day. Pinned in Task 3 (phases) and Task 5 (phone clock).
- **A changed table the stamp misses.** The phone would keep a stale plan for good. Each table read has its own test case. Pinned in Tasks 3 and 4.
- **A settings row naming a character or system that is gone.** The remaining ones are used; with none left the planner says so instead of failing. Pinned in Task 4.
- **No game data, no map, no prices, no colonies.** Each resource answers 200 with the page's own empty sentence. Pinned in Tasks 3 and 4, drawn in Tasks 5 and 6.
- **The browser's Back button after a settings change.** Next.js restores the old page payload; the planner must not show, then save, the old settings. Pinned in Task 1.

## File Structure

| File | Responsibility |
| --- | --- |
| `src/lib/db/pi-settings.ts`, `src/app/api/pi/settings/route.ts`, `src/app/pi/use-planner-settings.ts` | Settings: storage, write route, the page's state and saving |
| `src/lib/pi/line.ts`, `market-words.ts`, `planner/words.ts`, `planner/setup-lines.ts`, `colonies/words.ts` | Every sentence the page and the API share |
| `src/lib/pi/views/{market,colonies,planner}.ts` | Pure: data in, JSON view out |
| `src/lib/pages/pi-api.ts` | Loads the data and calls the view builders |
| `android/…/model/Pi.kt`, `model/PiClock.kt` | JSON shapes; what depends on the time |
| `android/…/screens/PiScreen.kt`, `PiColoniesTab.kt`, `PiMarketTab.kt`, `PiPlannerTab.kt` | The section |

---

### Task 1: Planner settings on the server

**Files:**
- Create: `src/lib/db/pi-settings.ts`, `src/app/api/pi/settings/route.ts`, `src/app/pi/use-planner-settings.ts`
- Modify: `db/schema.sql` (after `pi_resource_observations`), `tests/db/helpers.ts` (truncate list), `src/app/pi/page.tsx`, `src/app/pi/PiPlanner.tsx`
- Test: create `tests/db/pi-settings.test.ts`, `tests/api/pi-settings-route.test.ts`, `tests/components/pi/planner-settings.test.tsx`; update `tests/db/schema.test.ts`, `tests/components/pi/support.tsx`, `tests/components/pi-planner.test.tsx`, `tests/components/pi/{SystemsTable,PlanSection,SystemPlanets}.test.tsx`

**Interfaces:**
- Consumes (existing, `src/lib/pi/planner/settings.ts`): `PlannerSettings`, `DEFAULT_SETTINGS`, `parseSettings(raw: unknown): PlannerSettings`. Existing `storedJson`, `forget` in `src/app/pi/storage.ts`.
- Produces:

```sql
-- The PI planner's settings, one row. No row means the defaults.
CREATE TABLE IF NOT EXISTS pi_planner_settings (
  id         int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  settings   jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
```

```ts
// src/lib/db/pi-settings.ts
/** The stored settings through parseSettings; null when there is no row. */
export async function getPlannerSettings(): Promise<PlannerSettings | null>;
export async function savePlannerSettings(settings: PlannerSettings): Promise<void>;
export async function clearPlannerSettings(): Promise<void>;

// src/app/pi/use-planner-settings.ts
export function usePlannerSettings(loaded: PlannerSettings | null, loadedAt: number): {
  settings: PlannerSettings;
  change: (next: PlannerSettings) => void;
  reset: () => void;
  /** The newest save did not go through. */
  failed: boolean;
};

// PiPlanner gains two props
savedSettings: PlannerSettings | null;  // null: no row
loadedAt: number;                       // the page's `now`
```

Decisions:
- `PUT /api/pi/settings`: a JSON object → `parseSettings`, store, answer the parsed settings. JSON `null` → delete the row, answer `DEFAULT_SETTINGS`. Unparseable JSON, an array, or any other non-object → `400 { error: "invalid settings" }`, nothing stored. Invalid JSON must not be mistaken for `null`.
- The first render uses `loaded ?? DEFAULT_SETTINGS`. There is no effect that swaps settings in, apart from the carry-over.
- Saves go out one at a time. While one is in flight only the newest waiting value is kept, so typing does not queue up requests. The answer never overwrites what is on screen. A rejected fetch, a non-2xx answer or `res.redirected` is a failure; the next successful save clears it.
- The notice is `<p role="status" className="yo-bad">Settings not saved</p>` directly under `PlannerSettingsBar`.
- Carry-over, once on mount: with `loaded === null` and an object under `pi.planner`, show and PUT `parseSettings(it)`, and remove the entry only when that PUT succeeds. With a stored row, or an entry that is not an object, just remove the entry. `reset` removes it too.
- Back button: a module variable `edited: { page: number; settings: PlannerSettings } | null`, written by `change` and `reset` with the `loadedAt` they happened under. On mount, `edited` wins when `edited.page >= loadedAt`; a freshly loaded page has a later `loadedAt` and wins otherwise.

- [ ] **Step 1: Write the failing database and route tests**

```ts
// tests/db/pi-settings.test.ts
it("has no settings until some are saved, and none after a clear", async () => {
  expect(await getPlannerSettings()).toBeNull();
  await savePlannerSettings({ ...DEFAULT_SETTINGS, resetDays: 7, characterIds: [90000001] });
  await savePlannerSettings({ ...DEFAULT_SETTINGS, resetDays: 5 });
  expect(await getPlannerSettings()).toEqual({ ...DEFAULT_SETTINGS, resetDays: 5 });
  await clearPlannerSettings();
  expect(await getPlannerSettings()).toBeNull();
});
it("reads a row an older version wrote field by field", async () => {
  await pool.query(`INSERT INTO pi_planner_settings (settings) VALUES ('{"resetDays":99,"selling":"orders"}')`);
  expect(await getPlannerSettings()).toEqual({ ...DEFAULT_SETTINGS, selling: "orders" });
});

// tests/api/pi-settings-route.test.ts (mock the db module as tests/api/pi-observations-route.test.ts does)
it("is not a public path", () => expect(isPublicPath("/api/pi/settings")).toBe(false));
it("stores what parseSettings accepts and answers with it", async () => {
  const res = await PUT(put({ resetDays: 7, lowsecTax: -3 }));
  expect(res.status).toBe(200);
  expect(savePlannerSettings).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, resetDays: 7 });
  expect(await res.json()).toEqual({ ...DEFAULT_SETTINGS, resetDays: 7 });
});
it("clears on null and answers with the defaults", async () => {
  const res = await PUT(put(null));
  expect(clearPlannerSettings).toHaveBeenCalledOnce();
  expect(await res.json()).toEqual(DEFAULT_SETTINGS);
});
it("400s broken JSON and anything that is not an object, touching nothing", async () => {
  for (const req of [raw("{nope"), put([1]), put("x"), put(3)]) expect((await PUT(req)).status).toBe(400);
  expect(savePlannerSettings).not.toHaveBeenCalled();
  expect(clearPlannerSettings).not.toHaveBeenCalled();
});
```

Add `"pi_planner_settings"` between `"pi_planet_observations"` and `"pi_resource_observations"` in `tests/db/schema.test.ts`.

- [ ] **Step 2: Run** `npm test -- tests/db/pi-settings.test.ts tests/api/pi-settings-route.test.ts tests/db/schema.test.ts`. Expected: FAIL (modules and table missing).
- [ ] **Step 3: Implement** the table, the truncate entry, the db module and the route. Run again: PASS.
- [ ] **Step 4: Write the failing component tests** in `tests/components/pi/planner-settings.test.tsx`. Add to `support.tsx` a `stubSettings(answer?: () => Promise<Response>)` that stubs `fetch` for `/api/pi/settings` and exposes the parsed bodies in order, and give its `show` the props `savedSettings` (default null) and `loadedAt` (default: a counter that grows by one per call, so tests do not share `edited`).

| Test | Assertion |
| --- | --- |
| renders the stored settings at once | `renderToString` with `savedSettings: { ...DEFAULT_SETTINGS, selling: "orders" }` has Orders checked |
| saves every change | after choosing Orders, the last body has `selling: "orders"` |
| keeps the change when saving fails | with a 500, "Settings not saved" shows and Orders stays checked; a later 200 removes the notice |
| treats a redirect to the login page as a failure | `redirected: true` → the notice shows |
| sends one save at a time, then only the newest | hold the first answer, type 4, 5, 6 in "Reset every" → 2 requests in all, the second with `resetDays: 6` |
| carries the browser's settings over once | null row and `pi.planner` = `{"resetDays":7}` → one PUT with 7, the field shows 7, the entry is gone |
| keeps the browser's entry when the carry-over fails | with a 500 the entry is still there and the field shows 7 |
| drops the entry when the server has settings | row with 5 and entry with 7 → no PUT, field shows 5, the entry is gone |
| resets | "Reset to defaults" sends `null` and the field shows 3 |
| survives the Back button | change to 7 under `loadedAt: 1000`, unmount, mount again with the old props → 7; mount with `loadedAt: 2000` and a row of 5 → 5 |

- [ ] **Step 5: Implement** the hook, use it in `PiPlanner`, and load `getPlannerSettings()` in `page.tsx`. Run: PASS.
- [ ] **Step 6: Move the old tests over.** Where a test put settings in local storage, pass `savedSettings`; where it read them back (`stored()`), read the last request body. Delete only "applies stored settings after mount, while the server renders the defaults", which Step 4 replaces.
- [ ] **Step 7: Run** `npm test` and `npm run typecheck`. Expected: all pass.
- [ ] **Step 8: Commit** `PI planner: the settings are kept on the server`.

---

### Task 2: The page's wording in pure modules

A refactor. The page's text and markup stay exactly as they are, and the existing component tests prove it.

**Files:**
- Create: `src/lib/pi/line.ts`, `src/lib/pi/market-words.ts`, `src/lib/pi/planner/setup-lines.ts`, `src/app/pi/LineText.tsx`
- Move: `src/app/pi/words.ts` → `src/lib/pi/planner/words.ts`; `src/app/pi/colony-words.ts` → `src/lib/pi/colonies/words.ts`; `tests/components/pi/colony-words.test.ts` → `tests/pi/colonies/words.test.ts`. Update every import; leave no re-export behind.
- Modify: `src/lib/pi/colonies/status.ts`; in `src/app/pi/`: `PiLoading`, `PiPanel`, `PiColonies`, `ColonyPanel`, `SetupPanel`, `SetupsTable`, `ChainsTable`, `SystemsTable`, `SystemPlanets`, `PlanSection`, `Ranking`, `ScopeNotice`, `PiPlanner` (all `.tsx`)
- Test: create `tests/pi/market-words.test.ts`, `tests/pi/planner/setup-lines.test.ts`, `tests/pi/planner/words.test.ts`; extend `tests/pi/colonies/{words,status}.test.ts`

**Interfaces:**
- Consumes: existing types `Colony`, `ColonyFlow`, `ImportLine`, `ColonyExtractor`, `PriceIndex`, `ProductIndex`, `SetupResult`, `ChainResult`, `Plan`, `PlanSlot`, `SystemScore`, `ColoniesTotal`, `PlannerSettings`.
- Produces (the third column says where the words are today):

```ts
// src/lib/pi/line.ts
/** One line of text; the `mono` parts are figures, set in the mono face on the page. */
export type Line = (string | { mono: string })[];
export function lineText(line: Line): string;

// src/lib/pi/market-words.ts
export const PI_LOADING: string;                                    // PiLoading
export function iskOrDash(value: number | null | undefined): string; // PiPanel
export function spreadText(price: PiPrice | null): string;           // PiPanel: "11.1%"
export function onMarketText(price: PiPrice | null): string;         // PiPanel: onMarket
export function perCycleText(recipe: PiRecipe): string;              // PiPanel: perCycle

// src/lib/pi/planner/setup-lines.ts, all from SetupPanel
export function setupTitle(spec: SetupSpec, index: ProductIndex, planetTypes: PiPlanetType[]): string;
/** The panel's lines in order, without the assumptions sentence. */
export function setupLines(setup: SetupResult, index: ProductIndex, selling: PlannerSettings["selling"], slot?: PlanSlot): Line[];
export function chainLines(chain: ChainResult, index: ProductIndex, planetTypes: PiPlanetType[], selling: PlannerSettings["selling"]): { stages: Line[]; lines: Line[] };

// src/lib/pi/planner/words.ts, added to what it has
export const ASSUMED_NOTE: string;                                        // Ranking
export function setupMargin(r: SetupResult): number | null;               // SetupsTable
export function setupsEmptyText(skippedForPrice: number): string;         // SetupsTable
export const CHAINS_EMPTY: string;                                        // ChainsTable
/** RankingFoot's lines: the asterisk's meaning when `marked`, the customs tax, what was left out. */
export function rankingNotes(marked: boolean, leftOut: number, noun: "setup" | "product"): string[];
export function leftOutText(count: number, noun: "setup" | "product"): string;
export function nobodyText(settings: PlannerSettings): string;            // PiPlanner, both sentences
export function planetCounts(system: PiSystem, planetTypes: PiPlanetType[]): string;   // SystemsTable
export function noneInRangeText(systems: PiSystem[], maxJumps: number): string;        // SystemsTable
export function inUseText(chosen: SystemScore[], byDefault: boolean): string;          // SystemsTable
export function placeOf(slot: PlanSlot, systems: PiSystem[]): string;                  // PlanSection
export function isAssumed(slot: PlanSlot): boolean;                                    // PlanSection
/** Label, value and whether it carries the asterisk, in the page's order. */
export function planTotals(plan: Plan): { label: string; value: string; marked: boolean }[];
export function planNotes(plan: Plan): string[];                                       // PlanSection
export function coloniesText(total: ColoniesTotal): string;                            // PlanSection
/** "Sentence: A, B." with every name, or the sentence alone. */
export function warningText(line: WarningLine): string;

// src/lib/pi/colonies/words.ts, added to what it has
export const COLONIES_EMPTY: string;                                      // PiColonies, "No colonies yet. …"
export const COLONIES_NOTES: readonly string[];                           // the table's two standing notes
export const PARTIAL_NOTE: string;                                        // "* leaves out goods with no price"
export function goods(typeIds: number[], index: ProductIndex): string;    // PiColonies
export function estimateNote(someUnpriced: boolean): string;              // PiColonies, under the estimate
export function slotsText(used: number, planets: number): string;         // "2 of 5 colonies"
/** "Aqueous Liquids · 5 heads · 2.4k an hour · 171k in all", or "No program". No clock in it. */
export function extractorFacts(e: ColonyExtractor, index: ProductIndex): string;
export function factoryLines(flow: ColonyFlow, index: ProductIndex): string[];
/** "Water · 1.9k a day · 1.9k in stock", without the run-out. */
export function importFacts(line: ImportLine, index: ProductIndex): string;
export function exportLines(flow: ColonyFlow, prices: PriceIndex, index: ProductIndex): string[];
export function stockLines(colony: Colony, index: ProductIndex): string[];
export function unpricedText(typeIds: number[], index: ProductIndex): string | null;
export function scopeNoticeText(names: string[]): string | null;          // ScopeNotice

// src/lib/pi/colonies/status.ts; colonyAttention now uses it
export type DueReason = "extractor" | "noProgram" | "inputs";
/** Everything the colony waits for, in the order a tie is settled. `atMs` null: now. */
export function colonyDue(colony: Colony, flow: ColonyFlow): { reason: DueReason; atMs: number | null }[];
```

`LineText({ line }: { line: Line })` draws the `mono` parts as `<span className="yo-mono">`. Keep the non-breaking spaces of `haulText`. The page keeps its links in "Made from" and "Used in", its folded warning names, and `% extracted so far`, which it adds around the shared text itself.

- [ ] **Step 1: Write the failing tests**

```ts
// market-words
expect(onMarketText({ ...price, sellVolume: 1_200_000, sellOrders: 48, buyVolume: 850_000, buyOrders: 1 }))
  .toBe("1.2M units for sale (48 orders) · 850k units wanted (1 order)");
expect(onMarketText(null)).toBe("—");
expect(perCycleText({ cycleSeconds: 1800, outputQuantity: 20, inputs: [] })).toBe("20 per 30 min");
expect(perCycleText({ cycleSeconds: 3600, outputQuantity: 5, inputs: [] })).toBe("5 per hour");

// setup-lines: the best setup of tests/components/pi-planner.test.tsx's market, for Alice, selling instantly
expect(setupLines(best, index, "instant").map(lineText)).toEqual([
  "22 Advanced Industry Facilities, 1 launchpad, 2 storage · setup 13.29M ISK",
  "In per day: 21,120 Processed A at 450.00 ISK, 21,120 Processed B at 450.00 ISK",
  "Out per day: 2,640 Refined AB at 11,000.00 ISK",
  "Revenue 29.04M − inputs 19.01M − import tax 1.27M − export tax 2.85M − fees 0.98M = 4.93M per day",
  "Hauling per reset: 24,077\u00a0m³\u00a0in\u00a0· 5,940\u00a0m³\u00a0out",
  "Working capital: 57.02M ISK for one reset's inputs",
]);

// planner words
expect(warningText({ sentence: "Stops", names: ["A", "B"] })).toBe("Stops: A, B.");
expect(warningText({ sentence: "2 slots are empty.", names: [] })).toBe("2 slots are empty.");
expect(rankingNotes(true, 1, "setup")).toEqual([
  "* rests on the assumed extraction rate", "Every profit rests on an assumed customs tax", "1 setup left out: a price is missing",
]);

// colony words, with extractor() of tests/pi/colonies/fixtures.ts on a product named "Raw A"
expect(extractorFacts(extractor(RA), index)).toBe("Raw A · 5 heads · 2.4k an hour · 171k in all");
expect(extractorFacts(emptyExtractor, index)).toBe("No program");
expect(scopeNoticeText(["Cy"])).toBe("1 character needs to log in again so PI can read their colonies: Cy.");
expect(scopeNoticeText([])).toBeNull();

// status: an extractor without a program, one that ends, and an import, in that order
expect(colonyDue(mixed, flow).map((d) => d.reason)).toEqual(["noProgram", "extractor", "inputs"]);
expect(colonyDue(mixed, flow)[0]!.atMs).toBeNull();
```

- [ ] **Step 2: Run** `npm test -- tests/pi`. Expected: FAIL (missing exports).
- [ ] **Step 3: Move the words** and make the components use them.
- [ ] **Step 4: Run** `npm test -- tests/pi tests/components` and `npm run typecheck`. Expected: PASS, with no expectation in `tests/components` changed other than import paths.
- [ ] **Step 5: Commit** `PI: the page's wording is in pure modules the API can use`.

---

### Task 3: The market and colonies resources

**Files:**
- Create: `src/lib/pi/colonies/phases.ts`, `src/lib/pi/views/market.ts`, `src/lib/pi/views/colonies.ts`, `src/lib/pages/pi-api.ts`, `src/app/api/v1/pi/market/route.ts`, `src/app/api/v1/pi/colonies/route.ts`, `tests/api/v1/fixture-pi.ts`
- Modify: `src/lib/api/v1/{resources,sync,stamps}.ts`, `src/lib/db/pi.ts` (export the skill ids), `tests/api/v1/fixture-data.ts`, `api-fixtures/v1/README.md`, `api-fixtures/v1/*.json` (generated)
- Test: create `tests/pi/colonies/phases.test.ts`, `tests/pi/views/market.test.ts`, `tests/pi/views/colonies.test.ts`; extend `tests/api/v1/routes.test.ts`, `tests/api/v1/contract.test.ts`

**Interfaces:**
- Consumes from Task 2: `lineText`; everything in `market-words.ts` and `colonies/words.ts`; `colonyDue(colony, flow): { reason; atMs: number | null }[]`. Existing: `loadPiMarket()`, `loadPiColonies()`, `colonyFlow`, `colonyValue`, `indexesOf`, `totalValue`, `indexProducts`, `programOf`, `priceFor`, `usedIn`, `attentionText`.
- Produces:

```ts
// src/lib/pi/views/market.ts — GET /api/v1/pi/market
export interface PiFact { label: string; value: string }
export interface PiMarketView {
  /** ISO; the oldest Jita answer among the products. Null: no prices yet. */
  pricesAt: string | null;
  /** The page's sentence while the game data is missing; `tiers` is then empty. */
  empty: string | null;
  /** Raw, Processed, Refined, Specialized, Advanced. */
  tiers: { label: string; products: PiMarketProduct[] }[];
}
export interface PiMarketProduct {
  typeId: number; name: string;
  /** The row's price in each mode, "450 ISK" or "—". */
  sell: string; buy: string; split: string;
  /** Sell, Buy, Spread, 5% sell, 5% buy. */
  figures: PiFact[];
  /** On market; Made from or Found on; Used in; Volume. */
  facts: PiFact[];
}
export function marketView(market: PiMarketData): PiMarketView;

// src/lib/pi/views/colonies.ts — GET /api/v1/pi/colonies
export interface PiColoniesView {
  /** Who must log in again on the site; null for nobody. */
  scopeNotice: string | null;
  /** "3 of 9". */
  used: string;
  /** By name. `checkedAt` ISO, null: not checked yet. */
  characters: { id: number; name: string; slots: string; checkedAt: string | null }[];
  /** All colonies together, by phase. Empty without colonies. */
  totals: { from: string | null; isk: string; note: string }[];
  empty: string | null;
  /** By character, then planet. The client sorts by what is due. */
  colonies: PiColonyView[];
  notes: string[];
}
export interface PiColonyView {
  key: string;                      // "9000001:40178000"
  characterName: string; planetName: string; planetType: string; ccLevel: number;
  sec: string; secClass: "sec-high" | "sec-low" | "sec-null";
  extracting: string;               // names, or "—"
  /** ISO: when the owner last opened the planet in game. */
  lastUpdate: string;
  extractors: { text: string; endsAt: string | null }[];   // null: no program
  stock: string[];
  phases: PiColonyPhase[];          // at least one
}
/** What holds from `from` until the next phase. The first phase has `from` null. */
export interface PiColonyPhase {
  from: string | null;
  making: string;                   // names, or "—"
  isk: string;                      // "152k", "152k*", "—"
  loss: boolean;
  /** Tie order. `at` ISO; null: now. */
  due: { reason: "noProgram" | "extractor" | "inputs"; at: string | null }[];
  /** Shown when `due` is empty. */
  idle: string;
  factories: string[];
  imports: { text: string; runsOutAt: string }[];
  exports: string[];
  /** "No price for Raw A"; null when every good has one. */
  unpriced: string | null;
}
export function coloniesView(data: PiColoniesData, market: PiMarketData): PiColoniesView;

// src/lib/pi/colonies/phases.ts
/** 0, then every distinct program start and end of these colonies, ascending: a flow is constant in between. */
export function phaseStarts(colonies: Colony[]): number[];
/** `build` at each start, equal neighbours merged; `from` is null for the first and ISO for the rest. */
export function phasesOf<T extends object>(starts: number[], build: (atMs: number) => T): (T & { from: string | null })[];

// src/lib/pages/pi-api.ts
export async function loadPiMarketView(): Promise<PiMarketView>;
export async function loadPiColoniesView(): Promise<PiColoniesView>;

// src/lib/api/v1/resources.ts, both `clock: false`
export const piMarketResource: () => Resource;     // "/api/v1/pi/market"
export const piColoniesResource: () => Resource;   // "/api/v1/pi/colonies"

// src/lib/api/v1/stamps.ts — InputStamps gains
pi: { market: string; colonies: string };

// src/lib/db/pi.ts
/** The skills getPiCharacterSkillRows reads. */
export const PI_SKILL_IDS: readonly number[];

// tests/api/v1/fixture-pi.ts
export async function seedPi(pool: Pool): Promise<void>;
```

**Why phases.** A colony's goods and ISK change only when a program starts or ends. A tag built against `ETAG_NOW` (1970) would see every extractor idle, so a price change on extracted goods would never move it, and a stored copy would show the old ISK after a program ended. Sending every phase makes the body independent of the clock, so `clock` is false and one build serves both the body and the tag.

**Stamps.** The PI stamps are hashes of `version` and only the digests below. They leave out the `global` stamp, whose names table moves for unrelated reasons.

| Source | market | colonies |
| --- | --- | --- |
| `market_prices` of types in `PI_GROUP_IDS`, without `updated_at`, `adjusted_price`, `average_price` | yes | with `jita_updated_at` reduced to "is it null" |
| `sde_meta` | yes | yes |
| `pi_colonies`, `pi_colony_pins`, `pi_colony_checks` | | yes |
| `characters`: `id`, `name`, `scopes` | | yes |
| `character_tags`, `character_tag_map` | | yes |
| `character_skills`: `skill_id`, `active_level` for `PI_SKILL_IDS` | | yes |

`scopes` is needed because the scope notice reads it and the existing `characters` digest leaves it out.

**Fixture world** (`seedPi`, called last in `seedApiFixtureDb`; every time is UTC):
- System Tama `30002813`, security 0.3. Gates in both directions between Perimeter `30000144` and Tama, ids `99000001` and `99000002`. Planets: `40178000` in Tama (type 2016, index 4), `40178001` in Tama (type 13, index 2), `49000001` in Perimeter (type 2016, index 1).
- Building types as in `tests/pages/pi-colonies.test.ts`: 2524 (group 1027, unpublished), 2473 and 2474 (1028), 2541 (1029), 2544 (1030), 2848 (1063).
- Skill levels: MAIN 2495:4, 2505:4, 33467:3, 16622:4, 3446:4; ALT 2495:2, 2505:3. Their types are not in the mini SDE, so the Skills fixtures do not change.
- Scopes: `PLANETS_SCOPE` for MAIN and ALT, none for FRESH. Checks for MAIN and ALT at `2026-03-14T11:40`.
- Prices, `jita_updated_at` `2026-03-14T11:30` (Aqueous Liquids `11:00`). Superconductors 9838 has none.

| Type | sell | buy | 5% sell | 5% buy | sell vol / orders | buy vol / orders |
| --- | --- | --- | --- | --- | --- | --- |
| 2268 Aqueous Liquids | 5.2 | 4.1 | 5.3 | 4 | 90000000 / 30 | 40000000 / 12 |
| 2309 Ionic Solutions | 5.1 | 4 | 5.2 | 3.9 | 80000000 / 25 | 30000000 / 10 |
| 2389 Plasmoids | 470 | 420 | 475 | 415 | 1000000 / 40 | 700000 / 20 |
| 2390 Electrolytes | 460 | 410 | 465 | 405 | 1100000 / 41 | 800000 / 22 |
| 3645 Water | 450 | 400 | 455 | 395 | 1200000 / 48 | 850000 / 1 |
| 9832 Coolant | 11700 | 10900 | 11800 | 10800 | 500000 / 42 | 250000 / 17 |

- Colonies. A program is 5 heads, 1200 per cycle, 7200-second cycles, 72 hours.
  - MAIN, Tama IV, level 4, last update `03-12T08:00`: Aqueous Liquids from `03-12T08:00`, two factories on schematic 121 (Water).
  - MAIN, Tama II, level 4, last update `03-10T09:00`: Ionic Solutions from `03-10T09:00`.
  - ALT, Perimeter I, level 3, last update `03-14T06:00`: two factories on schematic 66 (Coolant), stock 1920 Water and 3840 Electrolytes.

- [ ] **Step 1: Write the failing phase tests**

```ts
it("splits time at every program start and end", () => {
  const a = colony({ extractors: [extractor(1), emptyExtractor] });
  const b = colony({ planetId: 101, extractors: [extractor(2, T0 + HOUR)] });
  expect(phaseStarts([a, b])).toEqual([0, T0, T0 + HOUR, T0 + 72 * HOUR, T0 + 73 * HOUR]);
  expect(phaseStarts([colony()])).toEqual([0]);
});
it("merges neighbours that read the same", () => {
  expect(phasesOf([0, 10, 20], (at) => ({ isk: at < 20 ? "a" : "b" }))).toEqual([{ from: null, isk: "a" }, { from: iso(20), isk: "b" }]);
});
```

- [ ] **Step 2: Write the failing view tests** on `tests/pi/planner/fixtures.ts` and `tests/pi/colonies/fixtures.ts`:

```ts
it("has what an extraction colony makes before, during and after its program", () => {
  const market = marketData(withPrices(PRODUCTS, { [RA]: { sell: 6, buy: 5 } }));
  const data = { characters: [ann], colonies: [colony({ extractors: [extractor(RA)] })] };
  const [only] = coloniesView(data, market).colonies;
  expect(only!.phases.map(({ from, making, isk }) => ({ from, making, isk }))).toEqual([
    { from: null, making: "—", isk: "—" },
    { from: iso(T0), making: "Raw A", isk: "285k" },
    { from: iso(T0 + 72 * HOUR), making: "—", isk: "—" },
  ]);
  expect(only!.phases[1]!.due).toEqual([{ reason: "extractor", at: iso(T0 + 72 * HOUR) }]);
  expect(only!.extractors).toEqual([{ text: "Raw A · 5 heads · 2.4k an hour · 171k in all", endsAt: iso(T0 + 72 * HOUR) }]);
});
```

Also, one test each:
  - without colonies, `empty` is `COLONIES_EMPTY`, `totals` and `colonies` are `[]`, and `characters` is still filled;
  - goods without a price: `isk` ends in `*` when others have one and is `—` when none does; `unpriced` names them; `notes` starts with `PARTIAL_NOTE` when any phase has an asterisk;
  - an extractor without a program gives `due[0]` = `{ reason: "noProgram", at: null }`;
  - a colony with only unknown recipes has `idle: "Recipe not known"`, an empty one `"Nothing running"`;
  - **agreement with the page:** for three colonies (extraction, factory with imports, no program) and five moments (before, at start, mid-program, at expiry, a week after), the phase in force has the `making` and ISK that `colonyFlow` and `colonyValue` give at that moment, and its earliest `due` (null read as that moment) is `colonyAttention`'s;
  - market: Water priced as in the table gives `sell: "450 ISK"`, `buy: "400 ISK"`, `split: "425 ISK"`, spread `11.1%`, `Made from` = `Aqueous Liquids ×3,000 → 20 per 30 min`, `Used in` = `Coolant, Superconductors`, `Volume` = `0.19 m³ per unit`; a raw has `Found on` instead of `Made from`; a product without a price has dashes; an end product has `Used in` = `nothing — a final product`; without game data `empty` is `PI_LOADING` and `tiers` is `[]`.

- [ ] **Step 3: Run** `npm test -- tests/pi`. Expected: FAIL. **Implement** the phases, the two views and the loaders. Run: PASS.
- [ ] **Step 4: Write the failing API tests.** In `routes.test.ts` add both routes to `ROUTES`, put `/api/v1/pi/market` and `/api/v1/pi/colonies` after `/api/v1/training-overview` in the expected list, and in the 401 test. Then a table: each statement, and which PI paths `changed()` returns. Undo each statement afterwards.

| Statement | Moves |
| --- | --- |
| `UPDATE market_prices SET jita_buy_max = 500 WHERE type_id = 3645` | market, colonies |
| `UPDATE market_prices SET jita_updated_at = '2026-03-14T11:59:00Z' WHERE type_id = 2268` | market |
| `UPDATE pi_colonies SET upgrade_level = 5 WHERE planet_id = 40178000` | colonies |
| `UPDATE pi_colony_pins SET expiry_time = expiry_time + interval '1 hour' WHERE expiry_time IS NOT NULL` | colonies |
| `UPDATE pi_colony_checks SET checked_at = checked_at + interval '30 minutes'` | colonies |
| `UPDATE characters SET scopes = '{}' WHERE id = 9000001` | colonies |
| `UPDATE character_skills SET active_level = 5 WHERE character_id = 9000001 AND skill_id = 2495` | colonies |
| tag `PI` given to MAIN (FRESH leaves the list) | colonies |
| `UPDATE market_prices SET average_price = 1 WHERE type_id = 3645` | none |

- [ ] **Step 5: Implement** the resources, routes (`export const GET = v1Get(() => piMarketResource());`), stamps, sync entries, `seedPi`, and both resources in `fixture-data.ts`'s `globals`. Add `pi/market.json` and `pi/colonies.json` to the "covers the routes" test.
- [ ] **Step 6: Run** `npm run api:fixtures`, then `git diff --stat api-fixtures`. Expected: `pi/market.json` and `pi/colonies.json` are new, `sync.json` gains their two entries, and no other file changes. Check by eye in `pi/colonies.json`: `used` `3 of 9`; the notice names Example Pilot Three; totals `868.8k`, `1.1M`, `1.25M`, `1.02M`, `868.8k`; Tama IV makes Water for `152k` while its program runs; Perimeter I makes Coolant for `868.8k`, its Water runs out at `2026-03-15T06:00:00.000Z`.
- [ ] **Step 7: Document** both routes in `api-fixtures/v1/README.md` after "training overview": the interfaces above, the phase rule ("use the last phase whose `from` is null or has passed; the due entry with the earliest `at`, null meaning now, is what the colony needs"), and both in the "Listed" sentence.
- [ ] **Step 8: Run** `npm test` and `npm run typecheck`. Expected: all pass. **Commit** `PI in the app API: the market and the colonies`.

---

### Task 4: The planner resource

**Files:**
- Create: `src/lib/pi/views/planner.ts`, `src/app/api/v1/pi/planner/route.ts`
- Modify: `src/lib/pages/pi-api.ts`, `src/lib/api/v1/{resources,sync,stamps}.ts`, `tests/api/v1/fixture-pi.ts`, `tests/api/v1/fixture-data.ts`, `api-fixtures/v1/README.md`, `api-fixtures/v1/*.json` (generated)
- Test: create `tests/pi/views/planner.test.ts`; extend `tests/api/v1/routes.test.ts`, `tests/api/v1/contract.test.ts`

**Interfaces:**
- Consumes:
  - Task 1: `getPlannerSettings(): Promise<PlannerSettings | null>` (`src/lib/db/pi-settings.ts`), table `pi_planner_settings(id, settings, updated_at)`.
  - Task 2: `setupLines`, `chainLines`, `lineText`; from `planner/words.ts` `setupMargin`, `setupsEmptyText`, `CHAINS_EMPTY`, `rankingNotes`, `leftOutText`, `nobodyText`, `planetCounts`, `noneInRangeText`, `inUseText`, `ASSUMED_NOTE`, `placeOf`, `isAssumed`, `planTotals`, `planNotes`, `coloniesText`, `planWarningLines`, `warningText`, `haulText`, `slotHaul`, `setupFrom`, `KIND_LABEL`, `nameOf`; `PI_LOADING` from `market-words.ts`.
  - Task 3: `PiFact { label; value }` (`views/market.ts`), `phaseStarts(colonies)`, `phasesOf(starts, build)` (`colonies/phases.ts`), `InputStamps.pi`, `seedPi(pool)`.
  - Existing: `selectedCharacters`, `sellerOf`, `buildTables`, `buildContext`, `planFor`, `slotsWithKeys`, `assumptionText` (`planner/view.ts`); `scoreSystems`, `chosenSystems` (`planner/systems.ts`); `indexObservations`; `coloniesPerDay`; the loaders in `src/lib/pages/pi.ts`.
- Produces:

```ts
// src/lib/pi/views/planner.ts — GET /api/v1/pi/planner
export interface PiPlannerView {
  settings: PiFact[];
  /** Why there is nothing to show: no game data, or nobody selected. Then `body` is null. */
  empty: string | null;
  body: { make: PiSection; chains: PiSection; where: PiWhere; plan: PiPlan } | null;
}
/** A ranked list, best first. `top`: how many the page shows before "Show all". */
export interface PiSection { empty: string | null; top: number; rows: PiRow[]; notes: string[] }
export interface PiRow {
  /** Unique in its list. */
  key: string;
  typeId: number; name: string;
  tag: string | null;      // "Extract" | "Factory"; null for a chain
  detail: string | null;   // where it comes from, or where the slot is
  main: string;            // ISK a day, "4.93M" or "1.33M*"
  loss: boolean;
  figures: PiFact[];
  lines: string[];
}
export interface PiWhere { empty: string | null; top: number; rows: PiSystemRow[]; notes: string[] }
export interface PiSystemRow {
  id: number; name: string; sec: string; secClass: "sec-high" | "sec-low" | "sec-null";
  jumps: number; lowsecJumps: number;
  planets: string;         // "Barren 3 · Gas 1"
  score: string;           // "4.1M*" or "—"
  inUse: boolean;
}
export interface PiPlan {
  totals: PiFact[];
  /** "Your colonies now make about …", by phase. Empty without colonies. */
  coloniesNow: { from: string | null; text: string }[];
  warnings: string[];
  characters: { id: number; name: string; used: string; slots: PiRow[]; empty: number }[];
  notes: string[];
}
export function plannerView(input: {
  market: PiMarketData; characters: PlannerCharacter[]; systems: PiSystem[];
  observations: PiObservations; settings: PlannerSettings; colonies: Colony[];
}): PiPlannerView;

export async function loadPiPlannerView(): Promise<PiPlannerView>;  // pages/pi-api.ts
export const piPlannerResource: () => Resource;                     // "/api/v1/pi/planner", clock: false
// InputStamps.pi gains `planner: string`
```

Decisions:
- `settings`, in order: `Reset every` `3 days`; `Selling` `Instant`; `Seller` `Lowest fees (Alice)` or the chosen name; `Factory inputs` `Bought in Jita`; `Search within` `6 jumps of Jita`; `Characters` `Alice, Bob`, or `—`. Take the option labels from one exported list that `PlannerSettingsBar` also uses. The settings are filled even when `empty` is set.
- `make`: `top` 15, page order, `detail` is `setupFrom` plus ` · Barren or Temperate planet` where one is needed; figures `Stock needed`, `Margin`, `Hauling per reset`, `Setup cost`. `chains`: `top` 10, highest profit per planet first; `main` is per planet per day; figures `Planets`, `Profit per day`; lines are the stages, then the rest. Asterisks where the page puts them. The assumptions sentence is the last line.
- `where`: `top` 10. `inUse` for every chosen system, including the default one. Notes: `ASSUMED_NOTE` when any score is assumed, then `inUseText`.
- `plan`: figures of a slot are `Hauling per reset`; `detail` is `placeOf`, plus ` · share of the X chain`.
- Copy-template notes and buttons are not in the view.
- The stamp covers prices (as in the colonies stamp), `sde_meta`, `characters` (`id`, `name`, `scopes`), tags and tag map, the `PI_SKILL_IDS` levels, `pi_colonies`, `pi_colony_pins`, `pi_planet_observations`, `pi_resource_observations` and `pi_planner_settings` (the last three without `updated_at`). It leaves out `pi_colony_checks`: that table moves on every half-hourly check, nothing in this view shows it, and it would rebuild the plan each time.

- [ ] **Step 1: Write the failing view tests** with the market and characters of `tests/components/pi-planner.test.tsx` and `lowsecSystem` for the map:

```ts
const view = plannerView({ market, characters: [alice, bob, cara], systems: [], observations: none, settings: DEFAULT_SETTINGS, colonies: [] });
expect(view.settings).toContainEqual({ label: "Seller", value: "Lowest fees (Alice)" });
expect(view.settings).toContainEqual({ label: "Characters", value: "Alice, Bob" });
const best = view.body!.make.rows[0]!;
expect(best).toMatchObject({ typeId: XAB, name: "Refined AB", tag: "Factory", detail: "processed → refined", main: "4.93M", loss: false });
expect(best.figures).toContainEqual({ label: "Margin", value: "17.0%" });
expect(best.lines.at(-1)).toBe("Assumes 15% high-sec customs tax (10% owner + 5% NPC for Alice).");
expect(view.body!.make.rows.find((r) => r.tag === "Extract" && r.name === "Processed A")!.main).toBe("1.33M*");
```

One test each for:
  - `characterIds: [1, 999]` and `sellerId: 999`, `systemIds: [999]` → Alice alone, seller `Lowest fees (Alice)`, the top-scored system in use;
  - `characterIds: [999]` → `body` null, `empty` = `Select at least one character to rank setups.`; `characterIds: null` with only Cara → the `No character has Command Center Upgrades IV…` sentence;
  - no map → `where.empty` = `The map is still loading. It arrives a few minutes after an update; reload shortly.` and the plan still has its factories;
  - no prices at all → `make.empty` = `No setup can be ranked.`, `make.notes` has the left-out count, and nothing throws;
  - no game data → `empty` = `PI_LOADING`, `body` null;
  - `coloniesNow` for one extraction colony has three phases, and `[]` without colonies;
  - **agreement with the page:** `plan.totals` equals `planTotals` of the same `planFor`, and the slot count per character equals the plan's;
  - every `key` is unique within its list, with two like factories on one character.

- [ ] **Step 2: Run** `npm test -- tests/pi/views/planner.test.ts`. Expected: FAIL. **Implement** the view and the loader (`getPlannerSettings() ?? DEFAULT_SETTINGS`, `loadPiObservations(colonies)`). Run: PASS.
- [ ] **Step 3: Write the failing API tests** in `routes.test.ts`. The path sits between `/pi/market` and `/pi/colonies`. In Task 3's table these rows now also move the planner: `jita_buy_max`, `expiry_time`, and skill 2495 (one more slot). The others do not. Add:

| Statement | Moves |
| --- | --- |
| `UPDATE pi_planner_settings SET settings = settings \|\| '{"resetDays":7}'` | planner |
| `DELETE FROM pi_planner_settings` | planner |
| `UPDATE pi_planet_observations SET customs_tax = 0.2` | planner |
| `UPDATE pi_resource_observations SET units_per_hour = 40000` | planner |
| `UPDATE character_skills SET active_level = 5 WHERE character_id = 9000001 AND skill_id = 2505` | planner |

And, wrapping `planFor` the way that file wraps `loadFitData`:

```ts
it("plans again only when something the plan rests on changed", async () => {
  await syncList();
  vi.mocked(planFor).mockClear();
  await pool.query("UPDATE pi_colony_checks SET checked_at = now()");
  await pool.query("UPDATE market_prices SET jita_updated_at = now() WHERE jita_updated_at IS NOT NULL");
  await pool.query("UPDATE pi_planner_settings SET updated_at = now()");
  await syncList();
  expect(planFor).not.toHaveBeenCalled();
});
```

- [ ] **Step 4: Implement** the resource, route, stamp and sync entry. `seedPi` gains a settings row `{"characterIds":[9000001]}`, a customs reading on `40178000` (tax `0.05`, not an NPC office) and an extraction reading on `40178001` for Aqueous Liquids 2268 (`28000` units an hour, 10 heads, 72 hours). Do not use a resource MAIN extracts on that planet: a colony's own reading replaces a typed one, and the test above would then move nothing.
- [ ] **Step 5: Run** `npm run api:fixtures`. Expected diff: `pi/planner.json` new, one more entry in `sync.json`. Check that the best setup is a Coolant factory at `2.94M`, that there is one chain, that Tama is in use at 2 jumps scoring `2.06M`, that the plan gives Example Pilot One two Water extraction planets and 3 empty slots, and that `make.notes` says `1 setup left out: a price is missing`.
- [ ] **Step 6: Document** the route and its types in `api-fixtures/v1/README.md`, and name all three routes in the root `README.md`'s API table.
- [ ] **Step 7: Run** `npm test`, `npm run typecheck` and `npm run build`. Expected: all pass. **Commit** `PI in the app API: the planner`.

---

### Task 5: The app's PI section and its Colonies screen

**Files** (`S` = `android/shared/src/commonMain/kotlin/com/yutanios/app`, `T` = `android/shared/src/jvmTest/kotlin/com/yutanios/app`):
- Create: `S/model/Pi.kt`, `S/model/PiClock.kt`, `S/screens/PiScreen.kt`, `S/screens/PiColoniesTab.kt`, `T/PiContractTest.kt`, `T/PiClockTest.kt`, `T/PiScreenTest.kt`
- Modify: `S/ui/Shell.kt` (`Section`), `S/App.kt`, `S/time/Format.kt`, `S/model/Common.kt` (`Paths`), `T/ScreenshotsTest.kt`, `T/LiveSyncTest.kt` (`serializerFor`), `android/shared/src/commonTest/kotlin/com/yutanios/app/time/FormatTest.kt`

**Interfaces:**
- Consumes: `api-fixtures/v1/pi/{market,planner,colonies}.json`, decoded in tests with `Fixtures.decode(path, serializer)`; `resource`, `Screen(title, perCharacter)`, `whenMissing`, `rememberNow`, `Card`, `StatStrip`, `Disclosure`, `Tag`, `Place`, `Empty`, `RowLine`, `cardSegment`, `relativeTime`, `epochMs`.
- Produces:

```kotlin
// model/Pi.kt — the JSON, field for field; every field has a default
@Serializable data class PiFact(val label: String = "", val value: String = "")

@Serializable data class PiMarket(val pricesAt: String? = null, val empty: String? = null, val tiers: List<PiTier> = emptyList())
@Serializable data class PiTier(val label: String = "", val products: List<PiProduct> = emptyList())
@Serializable data class PiProduct(val typeId: Long = 0, val name: String = "", val sell: String = "—", val buy: String = "—", val split: String = "—",
    val figures: List<PiFact> = emptyList(), val facts: List<PiFact> = emptyList())

@Serializable data class PiPlanner(val settings: List<PiFact> = emptyList(), val empty: String? = null, val body: PiPlannerBody? = null)
@Serializable data class PiPlannerBody(val make: PiRows = PiRows(), val chains: PiRows = PiRows(), val where: PiWhere = PiWhere(), val plan: PiPlan = PiPlan())
@Serializable data class PiRows(val empty: String? = null, val top: Int = 0, val rows: List<PiRow> = emptyList(), val notes: List<String> = emptyList())
@Serializable data class PiRow(val key: String = "", val typeId: Long = 0, val name: String = "", val tag: String? = null, val detail: String? = null,
    val main: String = "", val loss: Boolean = false, val figures: List<PiFact> = emptyList(), val lines: List<String> = emptyList())
@Serializable data class PiWhere(val empty: String? = null, val top: Int = 0, val rows: List<PiSystemRow> = emptyList(), val notes: List<String> = emptyList())
@Serializable data class PiSystemRow(val id: Long = 0, val name: String = "", val sec: String = "", val secClass: String = "", val jumps: Int = 0,
    val lowsecJumps: Int = 0, val planets: String = "", val score: String = "", val inUse: Boolean = false)
@Serializable data class PiPlan(val totals: List<PiFact> = emptyList(), val coloniesNow: List<PiColoniesNow> = emptyList(), val warnings: List<String> = emptyList(),
    val characters: List<PiPlanCharacter> = emptyList(), val notes: List<String> = emptyList())
@Serializable data class PiColoniesNow(override val from: String? = null, val text: String = "") : PiPhase
@Serializable data class PiPlanCharacter(val id: Long = 0, val name: String = "", val used: String = "", val slots: List<PiRow> = emptyList(), val empty: Int = 0)

@Serializable data class PiColonies(val scopeNotice: String? = null, val used: String = "", val characters: List<PiColonyCharacter> = emptyList(),
    val totals: List<PiTotal> = emptyList(), val empty: String? = null, val colonies: List<PiColony> = emptyList(), val notes: List<String> = emptyList())
@Serializable data class PiColonyCharacter(val id: Long = 0, val name: String = "", val slots: String = "", val checkedAt: String? = null)
@Serializable data class PiTotal(override val from: String? = null, val isk: String = "—", val note: String = "") : PiPhase
@Serializable data class PiColony(val key: String = "", val characterName: String = "", val planetName: String = "", val planetType: String = "", val ccLevel: Int = 0,
    val sec: String = "", val secClass: String = "", val extracting: String = "—", val lastUpdate: String? = null,
    val extractors: List<PiExtractor> = emptyList(), val stock: List<String> = emptyList(), val phases: List<PiColonyPhase> = emptyList())
@Serializable data class PiExtractor(val text: String = "", val endsAt: String? = null)
@Serializable data class PiColonyPhase(override val from: String? = null, val making: String = "—", val isk: String = "—", val loss: Boolean = false,
    val due: List<PiDue> = emptyList(), val idle: String = "", val factories: List<String> = emptyList(), val imports: List<PiImport> = emptyList(),
    val exports: List<String> = emptyList(), val unpriced: String? = null) : PiPhase
@Serializable data class PiDue(val reason: String = "", val at: String? = null)
@Serializable data class PiImport(val text: String = "", val runsOutAt: String? = null)

// model/PiClock.kt
interface PiPhase { val from: String? }
/** The last phase whose start is null or has passed; null only for an empty list. */
fun <T : PiPhase> List<T>.at(now: Long): T?
enum class PiUrgency { Expired, Soon, Ok, Idle }
/** What a colony needs at `now`. `atMs` is null when idle. */
data class PiNeed(val urgency: PiUrgency, val text: String, val atMs: Long?)
data class PiColonyNow(val colony: PiColony, val phase: PiColonyPhase, val need: PiNeed)
fun needOf(phase: PiColonyPhase, now: Long): PiNeed
/** Soonest first, idle last, then by character and planet name. */
fun coloniesByNeed(colonies: List<PiColony>, now: Long): List<PiColonyNow>

// time/Format.kt, ports of src/lib/pi/colonies/words.ts
fun spanText(ms: Long): String
fun whenText(past: String, future: String, at: Long, now: Long): String

// Paths: PI_MARKET, PI_PLANNER, PI_COLONIES = "/api/v1/pi/market" and so on
// Section: PI("pi", "PI") after Wallet
@Composable fun PiScreen()
internal fun LazyListScope.piColonies(state: Res<PiColonies>, rows: List<PiColonyNow>, now: Long, open: Set<String>, onToggle: (String) -> Unit)
```

`needOf` follows the site: the earliest `due` wins, null counts as now, and a tie keeps list order. At or before now is Expired; within 24 hours, that moment included, is Soon. Texts: `Extractor has no program`, `Extractor ended 3 h ago` / `Extractor ends in 1 d 4 h`, `Inputs ran out 2 h ago` / `Inputs run out in 6 h`, or `phase.idle`. An unknown reason is skipped.

Screen, top to bottom, `Screen("PI", perCharacter = false)`:
1. `scopeNotice` in a card, when there is one.
2. `StatStrip`: `Colonies` and `ISK a day`, the second from `totals.at(now)`, `—` without colonies. Its note, which is long, goes under the strip in full.
3. One line per character: `Example Pilot One · 2 of 5 colonies · checked 20 m ago`, or `not checked yet`.
4. The colonies as `cardSegment` slices with `Disclosure` rows. Closed: planet with its security, character, the need in its colour (Expired `Yo.bad`, Soon `Yo.accent`, Ok `Yo.text`, Idle `Yo.textMuted`), what it makes, ISK a day (`Yo.bad` for a loss). Open: planet type and command centre level, then Extractors (text, then ` · ends in …` or ` · ended … ago`), Factories, Imports (` · runs out in …` or ` · ran out … ago`), Exports (`Nothing right now` when empty), Stock with `as of 14 h ago`, and `unpriced`.
5. `notes`. With no colonies, `empty` in place of 4 and 5.

The clock is `rememberNow()`, read in the screen's body; the open rows are kept in `rememberSaveable`. In this task the section shows Colonies alone; Task 6 adds the tabs.

- [ ] **Step 1: Write the failing clock tests**

```kotlin
// FormatTest
assertEquals("12 m", spanText(12 * m)); assertEquals("3 h", spanText(3 * h + 59 * m)); assertEquals("1 d", spanText(d))
assertEquals("1 d 4 h", spanText(d + 4 * h)); assertEquals("0 m", spanText(-5 * h))

// PiClockTest
private val phase = PiColonyPhase(due = listOf(PiDue("extractor", "2026-03-15T08:00:00.000Z")), idle = "Nothing running")
@Test fun countsDownWithNoNewSync() {
    assertEquals(PiNeed(PiUrgency.Ok, "Extractor ends in 1 d 1 h", end), needOf(phase, end - 25 * h))
    assertEquals(PiNeed(PiUrgency.Soon, "Extractor ends in 1 d", end), needOf(phase, end - 24 * h))
    assertEquals(PiNeed(PiUrgency.Expired, "Extractor ended 0 m ago", end), needOf(phase, end))
}
@Test fun anExtractorWithNoProgramNeedsTheOwnerNow() {
    val need = needOf(PiColonyPhase(due = listOf(PiDue("noProgram"), PiDue("extractor", "2026-03-15T08:00:00.000Z"))), end - h)
    assertEquals(PiUrgency.Expired, need.urgency); assertEquals("Extractor has no program", need.text)
}
@Test fun idleComesLast() { assertEquals(PiNeed(PiUrgency.Idle, "Nothing running", null), needOf(PiColonyPhase(idle = "Nothing running"), end)) }
```

- [ ] **Step 2: Write the failing contract tests** against the fixtures (`Fixtures.now` is `2026-03-14T12:00Z`)

```kotlin
@Test fun theThreeResourcesAreSynced() = listOf(Paths.PI_MARKET, Paths.PI_PLANNER, Paths.PI_COLONIES).forEach { assertTrue(it in Fixtures.paths, it) }
@Test fun coloniesByWhatIsDue() {
    val rows = coloniesByNeed(colonies.colonies, Fixtures.now)
    assertEquals(listOf("Tama II", "Perimeter I", "Tama IV"), rows.map { it.colony.planetName })
    assertEquals(listOf("Extractor ended 1 d 3 h ago", "Inputs run out in 18 h", "Extractor ends in 20 h"), rows.map { it.need.text })
    assertEquals(listOf("—", "868.8k", "152k"), rows.map { it.phase.isk })
    assertEquals("1.02M", colonies.totals.at(Fixtures.now)!!.isk)
}
/** The copy is a day old and the phone is offline: Tama IV's program has ended since. */
@Test fun aProgramThatEndedSinceTheSync() {
    val later = Fixtures.now + 24 * 3_600_000L
    val tama = coloniesByNeed(colonies.colonies, later).single { it.colony.planetName == "Tama IV" }
    assertEquals(PiUrgency.Expired, tama.need.urgency); assertEquals("Extractor ended 4 h ago", tama.need.text)
    assertEquals("—", tama.phase.isk); assertEquals("—", tama.phase.making)
    assertEquals("868.8k", colonies.totals.at(later)!!.isk)
}
@Test fun market() {
    val water = market.tiers[1].products.single { it.name == "Water" }
    assertEquals(listOf("450 ISK", "400 ISK", "425 ISK"), listOf(water.sell, water.buy, water.split))
    assertEquals(listOf("Raw", "Processed", "Refined", "Specialized", "Advanced"), market.tiers.map { it.label })
}
@Test fun planner() {
    val body = planner.body!!
    assertTrue(body.make.rows.isNotEmpty() && body.chains.rows.isNotEmpty())
    assertTrue(body.where.rows.single { it.name == "Tama" }.inUse)
    assertEquals(listOf("Example Pilot One"), body.plan.characters.map { it.name })
}
```

- [ ] **Step 3: Run** `./gradlew :shared:jvmTest`. Expected: FAIL to compile. **Implement** the models, clock functions and paths, and add the three paths to `serializerFor`. Run: PASS.
- [ ] **Step 4: Write the failing screen tests** in `PiScreenTest.kt` with `runComposeUiTest` and `Fixtures.app`, as `SwipeTest` does: tapping `PI` in the strip shows `Tama II` and `Extractor ended 1 d 3 h ago`; tapping Tama IV shows `Aqueous Liquids · 5 heads · 2.4k an hour · 171k in all · ends in 20 h`, and tapping again hides it; with a stored copy whose `colonies` is empty the `empty` sentence shows; with no stored copy the "Not on this phone yet" card shows.
- [ ] **Step 5: Implement** the section and the screen, and correct the "six sections" comments in `App.kt` and `Shell.kt`. Add `Shots.shot("pi-colonies", Section.PI) { PiScreen() }` to `ScreenshotsTest`.
- [ ] **Step 6: Run** `./gradlew :shared:jvmTest :androidApp:assembleDebug :desktopApp:assemble`. Expected: BUILD SUCCESSFUL. Draw it with `-Pshots=<scratch dir>` and look: nothing cut off at 390 dp.
- [ ] **Step 7: Commit** `PI in the app: the colonies, with what needs the owner first`.

---

### Task 6: The Market and Planner tabs

**Files** (`S`, `T` as in Task 5, under `android/shared/src/…/com/yutanios/app`):
- Create: `S/screens/PiMarketTab.kt`, `S/screens/PiPlannerTab.kt`, `S/screens/PiParts.kt`
- Modify: `S/screens/PiScreen.kt`, `T/ScreenshotsTest.kt`, `T/PiScreenTest.kt`

**Interfaces:**
- Consumes from Task 5 (`S/model/Pi.kt`, `PiClock.kt`):
  - `PiFact(label, value)`; `PiMarket(pricesAt, empty, tiers)`, `PiTier(label, products)`, `PiProduct(typeId, name, sell, buy, split, figures, facts)`;
  - `PiPlanner(settings, empty, body)`, `PiPlannerBody(make, chains, where, plan)`, `PiRows(empty, top, rows, notes)`, `PiRow(key, typeId, name, tag, detail, main, loss, figures, lines)`, `PiWhere(empty, top, rows, notes)`, `PiSystemRow(id, name, sec, secClass, jumps, lowsecJumps, planets, score, inUse)`, `PiPlan(totals, coloniesNow, warnings, characters, notes)`, `PiPlanCharacter(id, name, used, slots, empty)`;
  - `List<T : PiPhase>.at(now)`; `Paths.PI_MARKET`, `Paths.PI_PLANNER`; `PiScreen()`; `LazyListScope.piColonies(state, rows, now, open, onToggle)`.
  - Existing: `Tabs(labels, selected, onSelect)`, `Tile(EveImage.icon(typeId), size)`, `Disclosure`, `cardSegment`, `CardHead`, `Btn`, `Tag`, `Place`, `relativeTime`, `epochMs`.
- Produces:

```kotlin
enum class PiTab(val label: String) { Market("Market"), Planner("Planner"), Colonies("Colonies") }
enum class PiPriceMode(val label: String) { Sell("Sell"), Buy("Buy"), Split("Split") }
fun PiProduct.price(mode: PiPriceMode): String
@Composable fun PiScreen(initialTab: PiTab = PiTab.Colonies, initialMode: PiPriceMode = PiPriceMode.Sell)
/** Label left, value right; a value too long for the line goes under its label. */
@Composable internal fun PiFacts(facts: List<PiFact>)
internal fun LazyListScope.piMarket(state: Res<PiMarket>, mode: PiPriceMode, onMode: (PiPriceMode) -> Unit, now: Long, open: Set<String>, onToggle: (String) -> Unit)
internal fun LazyListScope.piPlanner(state: Res<PiPlanner>, now: Long, open: Set<String>, onToggle: (String) -> Unit, full: Set<String>, onFull: (String) -> Unit)
```

Decisions:
- The tab strip reads Market, Planner, Colonies, and opens on Colonies. The tab, price mode, open rows and "show all" choices are `rememberSaveable` in `PiScreen`, because the pager drops pages that are off screen. All three resources are read in `PiScreen`'s body.
- Open-row keys carry their list: `market:3645`, `make:<key>`, `chains:<key>`, `slot:<key>`, `colony:<key>`. Lazy item keys use the same strings, so no two items on the page share one.
- Market: the mode switch, `Jita prices as of 2 h ago` or `No Jita prices yet`, then a headed card per tier. A tier without products is left out. A row is icon, name, price; open, it shows `figures`, then `facts`.
- Planner: a card of `settings` ending in `Change these on the site`; then `empty`, or four headed parts: `What to make`, `Make it all yourself`, `Where`, `The plan`. Lists show `top` rows and a `Show all 23` / `Show top 15` button when there are more. A row shows icon, name, tag, `detail`, and `main` (`Yo.bad` for a loss); open, `figures`, then `lines`.
- Where rows do not open: security and name, an `in use` tag, `Jumps 3 · Low-sec jumps 1`, `planets`, `score`.
- The plan: `totals`, the `coloniesNow` text for now, the warnings, then a card per character with `used`, the slots, and one `Empty` row per empty slot; `notes` last.

- [ ] **Step 1: Write the failing tests** in `PiScreenTest.kt`:
  - the section opens on Colonies; `Market` shows `Water` with `450 ISK`; `Buy` changes it to `400 ISK`; the mode is still Buy after going to Planner and back, and after swiping to Wallet and back;
  - tapping Water shows `Aqueous Liquids ×3,000 → 20 per 30 min`;
  - Superconductors shows `—`;
  - Planner shows `Change these on the site` and the four headings, and tapping the first setup shows the first of its `lines` (read it from the decoded fixture);
  - a stored planner copy with `body: null` and an `empty` sentence shows that sentence and the settings, and none of the four headings;
  - a stored market copy with `empty` set shows that sentence;
  - a list of 20 made-up setups with `top = 15` shows `Show all 20`, and the twentieth after a tap.
- [ ] **Step 2: Run** `./gradlew :shared:jvmTest`. Expected: FAIL. **Implement** the tabs. Run: PASS.
- [ ] **Step 3: Draw** `pi-market` and `pi-planner` in `ScreenshotsTest` (planner with `heightDp = 12000`) and look at them: long warnings wrap, no figure is cut, nothing scrolls sideways.
- [ ] **Step 4: Run** `./gradlew :shared:jvmTest :androidApp:assembleDebug :desktopApp:assemble`. Expected: BUILD SUCCESSFUL.
- [ ] **Step 5: Commit** `PI in the app: the market and the planner`.

---

### Task 7: Version 0.2.0 and the documents

**Files:**
- Modify: `android/androidApp/build.gradle.kts`, `android/README.md`, `android/AGENTS.md`, `README.md`

**Interfaces:**
- Consumes: the seventh section `PI` (tabs Market, Planner, Colonies, opening on Colonies), the routes `GET /api/v1/pi/market`, `/pi/planner`, `/pi/colonies`, and `PUT /api/pi/settings`, all in place.
- Produces: `versionName = "0.2.0"`, `versionCode = 6`.

- [ ] **Step 1: Set the version** in `android/androidApp/build.gradle.kts`.
- [ ] **Step 2: Update the documents.**
  - `android/AGENTS.md`: "The six sections" → "The seven sections"; under the clock exception add `model/PiClock.kt`, and that PI resources send phases, of which the phone picks the one in force.
  - `android/README.md`: add PI to the swipe list, and one line on what the section shows and that planner settings are changed on the site.
  - `README.md`: "minus PI and Settings" → "minus Settings"; PI in the app's list of screens; the PI row says the planner settings are kept on the server; correct both test counts from the runs below.
- [ ] **Step 3: Run everything.** `npm test`, `npm run typecheck`, `npm run build`, then `./gradlew :shared:jvmTest :androidApp:assembleDebug :desktopApp:assemble`. Expected: all pass. `grep -rn "six sections" android --include=*.md --include=*.kt` finds nothing.
- [ ] **Step 4: Check the built version.** `$ANDROID_HOME/build-tools/*/aapt2 dump badging android/androidApp/build/outputs/apk/debug/androidApp-debug.apk | head -1` shows `versionCode='6' versionName='0.2.0'`.
- [ ] **Step 5: Commit** `Android app 0.2.0: PI`.

**After the plan (owner's go-ahead needed):** deploy the site first, since the app needs the routes. Then run `./gradlew :androidApp:assembleRelease` with the existing `keystore.properties` and hand over `androidApp-release.apk`.
