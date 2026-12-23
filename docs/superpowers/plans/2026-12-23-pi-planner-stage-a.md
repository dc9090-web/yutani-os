# PI Planner, Stage A (What to Make) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Planner tab on `/pi` ranks every sensible single-planet setup by ISK per day for the owner's skills and settings, shows each figure's breakdown, and compares "make it all yourself" chains.

**Architecture:** The profit model is pure TypeScript under `src/lib/pi/planner/` (rules, fees, settings, fits, setups, chains), client-safe and tested without a browser or database. The server adds the characters' PI and trade skills to the page's data; one client component owns the settings and re-ranks in the browser.

**Tech Stack:** Next.js server components, TypeScript, Postgres (`pg`), vitest + happy-dom + Testing Library, the app's CSS in `src/app/globals.css`.

**Spec:** `docs/superpowers/specs/2026-12-23-pi-planner-design.md` — read it before any task. This plan covers its Stage A: sections "Game rules the maths uses", "Settings", "1. Setups", "2. Make it all yourself" and the Stage A parts of "5. The page". Systems, observations and the plan are Stage B and are not built here.

## Global Constraints

- A setup whose profit needs a price that is missing is left out (`null`), never computed with zero.
- Every figure that rests on the assumed extraction rate or an assumed customs tax is marked as such in data (`assumptions`) and on screen.
- Everything under `src/lib/pi/planner/` is pure and client-safe: no imports from `src/lib/db/`, `src/lib/pages/`, `src/lib/config.ts` or Node built-ins.
- Figures are per day unless named otherwise; hauling is per reset; money is ISK as plain numbers.
- Rates are fractions in code (`0.10`), percentages on screen (`10%`).
- Web only: nothing under `android/` or `src/app/api/v1/` changes. Piece 1's Market tab keeps working unchanged.
- Imports use the `.js` suffix. DB tests use `tests/db/helpers.ts` against `eve_test`.
- Before each commit: `npm run typecheck` and `npm test` pass.
- Commit messages: a plain sentence in the repo's style, ending with the session's `Co-Authored-By` line.

## Review Focus

1. **A product with no price on the side a setup needs** (thin market, Fuzzwork gap) — the setup is absent from the table, and the table says how many setups were left out for a missing price. Tests in Task 3 and Task 5.
2. **Settings from local storage that are malformed or out of range** (reset 0 or 99 days, a negative tax, a seller id that no longer exists) — each field falls back to its default on its own; the page never throws. Tests in Task 1 and Task 5.
3. **A character with a low command-centre level or none selected** — fits use the given level's budget; a level-0 centre that cannot fit a setup yields no setup, not a negative count; with no characters selected the page says so instead of ranking. Tests in Task 2 and Task 5.
4. **A reset so long that one launchpad cannot hold a factory's inputs** — the fit adds storage or runs facilities part-time; output never exceeds what storage supports. Test in Task 2.
5. **Every setup losing money** (high taxes, Instant selling) — the table still lists them, sorted, with losses shown as negative figures, not hidden or clamped to zero. Test in Task 5.

---

### Task 1: Rules, fees and settings

**Files:**
- Create: `src/lib/pi/planner/rules.ts`, `src/lib/pi/planner/fees.ts`, `src/lib/pi/planner/settings.ts`
- Test: `tests/pi/planner/fees.test.ts`, `tests/pi/planner/settings.test.ts`

**Interfaces — produces:**

`rules.ts` (constants only):

```ts
export const COMMAND_CENTER: readonly { power: number; cpu: number }[]   // index = level 0..5
// [6000,1675] [9000,7057] [12000,12136] [15000,17215] [17000,21315] [19000,25415]
export const COMMAND_CENTER_COST = 81_000;
export const UPGRADE_COST: readonly number[] // to reach level 1..5: 580_000, 930_000, 1_200_000, 1_500_000, 2_100_000
export interface BuildingSpec { power: number; cpu: number; cost: number; capacity?: number }
export const BUILDING: Readonly<Record<"ecu" | "head" | "basic" | "advanced" | "hightech" | "storage" | "launchpad", BuildingSpec>>
// ecu 2600/400/45_000; head 550/110/0; basic 800/200/75_000; advanced 700/500/250_000;
// hightech 400/1100/525_000; storage 700/500/250_000 capacity 12_000; launchpad 700/3600/900_000 capacity 10_000
export const MAX_HEADS_PER_ECU = 10;
export const LINK_RESERVE = { power: 500, powerPerBuilding: 15, cpu: 400, cpuPerBuilding: 20 };  // heads are not buildings
export const TAX_BASE: readonly number[] // by tier 0..4: 5, 400, 7_200, 60_000, 1_200_000
export const HIGHSEC_NPC_TAX = 0.10; export const HIGHSEC_SKILL_CUT = 0.01; export const LOWSEC_NPC_TAX = 0.17;
export const HIGHTECH_PLANET_NAMES = ["Barren", "Temperate"] as const;
export const DECAY_PER_QUARTER_HOUR = 0.012; export const RATE_REFERENCE_DAYS = 3;
```

`fees.ts`:

```ts
export function salesTax(accounting: number): number          // 0.075 * (1 - 0.11 * accounting)
export function brokerFee(brokerRelations: number): number    // 0.03 - 0.003 * brokerRelations
export function highsecRate(customsCodeExpertise: number, ownerTax: number): number // 0.10 - 0.01*level + ownerTax
export function programFactor(days: number): number           // f(days)/f(3), f(L) = ln(1+0.012n)/(0.012n), n = L*96
export function exportFee(tier: PiTier, rate: number): number // per unit
export function importFee(tier: PiTier, rate: number): number // per unit, half of export
```

Before writing `fees.ts`, confirm the sales-tax and broker-fee formulas and the decay constant from a dated source (EVE University wiki "Tax" / "Trading" pages; a community PI tool or the wiki for the decay) and cite each in a comment with the date read. If a source contradicts the figure here, use the source's and say so in the report.

`settings.ts`:

```ts
export interface PlannerSettings {
  resetDays: number;                 // 1..14, default 3
  selling: "instant" | "orders";     // default "instant"
  sellerId: number | null;           // default null = lowest fees among the selected characters
  inputs: "bought" | "own";          // default "bought" (used by Stage B's plan only)
  lowsecRate: number;                // per head per hour at a 3-day program; 1..100_000, default 1_500
  lowsecTax: number;                 // 0..1, default 0.10
  highsecOwnerTax: number;           // 0..1, default 0.10
  maxJumps: number;                  // 1..12, default 6 (Stage B)
  shareCap: number;                  // 0.001..1, default 0.05 (Stage B)
  characterIds: number[] | null;     // null = the default selection
}
export const DEFAULT_SETTINGS: PlannerSettings
export function parseSettings(raw: unknown): PlannerSettings  // field by field; anything invalid → that field's default
```

- [ ] **Step 1: Write the failing tests.**

```ts
// fees.test.ts
expect(salesTax(5)).toBeCloseTo(0.03375, 10); expect(salesTax(0)).toBeCloseTo(0.075, 10);
expect(brokerFee(5)).toBeCloseTo(0.015, 10);  expect(brokerFee(0)).toBeCloseTo(0.03, 10);
expect(highsecRate(4, 0.10)).toBeCloseTo(0.16, 10); expect(highsecRate(5, 0.10)).toBeCloseTo(0.15, 10); expect(highsecRate(0, 0)).toBeCloseTo(0.10, 10);
expect(programFactor(3)).toBe(1);
expect(programFactor(14)).toBeCloseTo(0.4074, 3);
expect(programFactor(1)).toBeCloseTo(1.5387, 3);
expect(exportFee(1, 0.10)).toBe(40);            // the wiki's worked example: a 400 ISK processed unit at 10%
expect(importFee(1, 0.10)).toBe(20);
expect(exportFee(4, 0.15)).toBe(180_000);
// settings.test.ts
expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
expect(parseSettings("nonsense")).toEqual(DEFAULT_SETTINGS);
expect(parseSettings({ resetDays: 0, selling: "x", lowsecTax: -1, highsecOwnerTax: 2, lowsecRate: "fast", maxJumps: 99, shareCap: 0, sellerId: "a", inputs: 3, characterIds: [1, "b"] })).toEqual(DEFAULT_SETTINGS);
expect(parseSettings({ resetDays: 2, selling: "orders", lowsecRate: 2400, characterIds: [5, 6] })).toEqual({ ...DEFAULT_SETTINGS, resetDays: 2, selling: "orders", lowsecRate: 2400, characterIds: [5, 6] });
expect(parseSettings({ resetDays: 2.5 }).resetDays).toBe(2.5);   // fractional days are allowed
```

- [ ] **Step 2: Run** `npx vitest run tests/pi/planner` — expected: FAIL, modules not found.
- [ ] **Step 3: Implement** the three files.
- [ ] **Step 4: Run** `npm run typecheck && npm test` — expected: all pass.
- [ ] **Step 5: Commit.**

---

### Task 2: Fitting buildings onto a command centre

**Files:**
- Create: `src/lib/pi/planner/fit.ts`
- Test: `tests/pi/planner/fit.test.ts`, `tests/pi/planner/fixtures.ts` (shared hand-built products for Tasks 2, 3)

**Interfaces:**
- Consumes: Task 1's `rules.ts`; `PiProduct`, `PiRecipe` from `src/lib/pi/types.ts`.
- Produces:

```ts
export interface Buildings { ecus: number; heads: number; basic: number; advanced: number; hightech: number; launchpads: number; storage: number }
export interface Fit {
  buildings: Buildings;
  power: number; cpu: number;            // used, including the link reserve
  /** Units of the setup's product per hour, after part-time running. */
  outputPerHour: number;
  /** Units of each bought input per hour (empty for extraction). */
  inputsPerHour: { typeId: number; units: number }[];
  /** Raw resources extracted: heads assigned to each. Empty for factories. */
  headsByRaw: { typeId: number; heads: number }[];
  cost: number;                           // command centre, upgrades to `ccLevel`, and buildings
}
export type ProductIndex = ReadonlyMap<number, PiProduct>;
export function indexProducts(products: PiProduct[]): ProductIndex
export function buildingCount(b: Buildings): number        // everything except heads
export function withinBudget(b: Buildings, ccLevel: number): boolean
/** Extract-and-process on one planet. `productId` is a processed product, or a refined one whose two inputs' raws are both in `rawIds`. */
export function fitExtraction(index: ProductIndex, productId: number, rawIds: ReadonlySet<number>, ratePerHeadHour: number, ccLevel: number): Fit | null
/** Import inputs, run one reset, export. depth 1 = inputs one tier down; depth 2 = specialized from processed. */
export function fitFactory(index: ProductIndex, productId: number, depth: 1 | 2, resetHours: number, ccLevel: number): Fit | null
```

**Rules the fit follows** (the spec's "1. Setups" is the authority):

- Budget: `Σ power + LINK_RESERVE.power + LINK_RESERVE.powerPerBuilding × buildingCount ≤ COMMAND_CENTER[level].power`, and the same for CPU. Heads cost power and CPU but are not buildings; `ecus = ceil(total heads / 10)` per raw resource, summed.
- A facility's capacity per hour comes from its recipe: `outputQuantity × 3600 / cycleSeconds` out, `quantity × 3600 / cycleSeconds` of each input in. Nothing about tiers is hard-coded except which building runs a product: basic for tier 1, advanced for tiers 2 and 3, hightech for tier 4.
- Extraction, processed product: choose heads `h ≥ 1` and basic facilities `b ≥ 1`, one launchpad, no storage. Raw per hour = `min(h × rate, b × input capacity)`.
- Extraction, refined product: heads and basic facilities per raw, advanced facilities `a ≥ 1`, one launchpad. Output is the smallest stage capacity along the chain.
- Factory depth 1: `n ≥ 1` facilities, launchpads `L ≥ 1`, storage `S ≥ 0`. The inputs for the whole reset must fit: utilisation `u = min(1, (L × 10_000 + S × 12_000) / (input m³ per hour at full running × resetHours))`; output and inputs are scaled by `u`.
- Factory depth 2 (specialized from processed): final facilities `n3 ≥ 1`, and `n2[i] ≥ 1` for each refined input; output per hour is `min(n3 capacity, for each input: n2[i] output ÷ needed per unit of product)`; the bought inputs are the processed goods the refined facilities consume **at the utilised rate** (a processed product used by two refined recipes is summed); storage as for depth 1 on those inputs.
- Choose the candidate with the highest `outputPerHour`; ties → lowest `cost`; then fewest buildings. The search must be exhaustive over these choices or provably equivalent; all fits for all products at one level must complete in well under a second in total (assert `< 1500 ms` for the full hand-built set in the test to catch a runaway enumeration).
- Return `null` when no candidate fits the budget, when the product has no recipe, when an input is unknown, or when `depth` does not apply (depth 2 for a product that is not tier 3; extraction for a product whose raws are not all in `rawIds`).

**Fixtures** (`tests/pi/planner/fixtures.ts`): raws `RA`, `RB`, `RC` (tier 0, volume 0.005), each yielding processed `PA`, `PB`, `PC` (3000 → 20 per 1800 s, volume 0.19); refined `XAB` from `PA` 40 + `PB` 40 → 5 per 3600 s and `XAC` from `PA` 40 + `PC` 40 → 5 (volume 0.75); specialized `SP2` from `XAB` 10 + `XAC` 10 → 3 per 3600 s (volume 3); a helper to set prices.

- [ ] **Step 1: Write the failing tests.** Hand-checked at command-centre level 5:

```ts
// processed, 1_500 per head per hour: 16 heads on 2 units feed 4 basic facilities
const e = fitExtraction(index, PA, new Set([RA]), 1500, 5)!;
expect(e.buildings).toEqual({ ecus: 2, heads: 16, basic: 4, advanced: 0, hightech: 0, launchpads: 1, storage: 0 });
expect(e.outputPerHour).toBe(160);                       // 24_000 raw per hour → 160 processed
expect(e.power).toBe(18_505);
// processed, 6_000 per head per hour: one unit, ten heads, ten facilities
const e6 = fitExtraction(index, PA, new Set([RA]), 6000, 5)!;
expect(e6.buildings).toMatchObject({ ecus: 1, heads: 10, basic: 10 });
expect(e6.outputPerHour).toBe(400);
// refined on one planet needs both raws
expect(fitExtraction(index, XAB, new Set([RA]), 1500, 5)).toBeNull();
const r = fitExtraction(index, XAB, new Set([RA, RB]), 1500, 5)!;
expect(r.buildings.advanced).toBeGreaterThanOrEqual(1);
expect(r.headsByRaw.map((x) => x.typeId).sort()).toEqual([RA, RB].sort());
// factory, refined from processed, 72 h reset: 22 facilities, 1 launchpad, 2 storage
const f = fitFactory(index, XAB, 1, 72, 5)!;
expect(f.buildings).toEqual({ ecus: 0, heads: 0, basic: 0, advanced: 22, hightech: 0, launchpads: 1, storage: 2 });
expect(f.outputPerHour).toBe(110);
expect(f.inputsPerHour).toEqual([{ typeId: PA, units: 880 }, { typeId: PB, units: 880 }]);
expect(f.cost).toBe(13_291_000);
// part-time: five specialized facilities fed by nine + nine refined beats four fed by eight + eight
const s = fitFactory(index, SP2, 2, 72, 5)!;
expect(s.buildings.advanced).toBe(23);
expect(s.outputPerHour).toBeCloseTo(13.5, 10);
expect(s.inputsPerHour.find((x) => x.typeId === PA)!.units).toBeCloseTo(720, 6);   // PA feeds both refined inputs
// Review Focus 4: a 14-day reset cannot stock 22 facilities; output respects storage
const long = fitFactory(index, XAB, 1, 14 * 24, 5)!;
const inputM3 = long.inputsPerHour.reduce((sum, x) => sum + x.units * 0.19, 0) * 14 * 24;
expect(inputM3).toBeLessThanOrEqual(long.buildings.launchpads * 10_000 + long.buildings.storage * 12_000 + 1e-6);
// Review Focus 3: every level stays in budget, and level 0 fits nothing it cannot power
for (const level of [0, 1, 2, 3, 4, 5]) for (const fit of [fitExtraction(index, PA, new Set([RA]), 1500, level), fitFactory(index, XAB, 1, 72, level), fitFactory(index, SP2, 2, 72, level)])
  if (fit) { expect(withinBudget(fit.buildings, level)).toBe(true); expect(fit.outputPerHour).toBeGreaterThan(0); }
expect(fitFactory(index, PA, 1, 72, 5)).toBeNull();     // a processed product has no factory setup
expect(fitFactory(index, XAB, 2, 72, 5)).toBeNull();    // depth 2 is for specialized only
```

Also assert the timing bound described above.

- [ ] **Step 2: Run** `npx vitest run tests/pi/planner/fit.test.ts` — expected: FAIL.
- [ ] **Step 3: Implement** `fit.ts`. If a hand-checked expectation above disagrees with a correct implementation of the stated rules, stop and report the arithmetic rather than bending either.
- [ ] **Step 4: Run** `npm run typecheck && npm test` — expected: all pass.
- [ ] **Step 5: Commit.**

---

### Task 3: Setups, their economics, and chains

**Files:**
- Create: `src/lib/pi/planner/setups.ts`, `src/lib/pi/planner/chains.ts`
- Test: `tests/pi/planner/setups.test.ts`, `tests/pi/planner/chains.test.ts`

**Interfaces:**
- Consumes: Tasks 1 and 2; `PiMarketData`, `PiProduct`, `PiPlanetType` from `src/lib/pi/types.ts`; `HIGHTECH_PLANET_NAMES`.
- Produces, in `setups.ts`:

```ts
export interface SetupSpec {
  /** Stable: "x:<productId>:<planetTypeId>" or "f:<productId>:<depth>". */
  id: string;
  kind: "extract" | "factory";
  productId: number;
  /** extract: the planet type. factory: null. */
  planetTypeId: number | null;
  /** factory only. */
  depth: 1 | 2 | null;
  /** factory for an advanced product: true (Barren or Temperate only). */
  needsHightechPlanet: boolean;
}
export type Assumption = "rate" | "lowsecTax" | "highsecTax";
export interface Economics {
  ccLevel: number; resetDays: number; selling: "instant" | "orders";
  salesTax: number; brokerFee: number;
  /** Customs rate where this setup sits: low-sec for extraction, high-sec for factories. */
  customsRate: number;
  /** Per head per hour at the reset's program length (already scaled). Extraction only. */
  rate: number;
  /** Which of the inputs above are assumed rather than observed. */
  assumed: Assumption[];
}
export interface SetupResult {
  spec: SetupSpec; fit: Fit;
  outputPerDay: number;
  inputsPerDay: { typeId: number; units: number }[];
  revenue: number; inputCost: number; importTax: number; exportTax: number; fees: number; profit: number;  // per day
  haulInM3: number; haulOutM3: number;   // per reset
  workingCapital: number;                 // input cost for one reset
  assumptions: Assumption[];
}
export function listSetups(data: PiMarketData): SetupSpec[]
export function evaluateSetup(spec: SetupSpec, index: ProductIndex, data: PiMarketData, eco: Economics): SetupResult | null
export function economicsFor(kind: "extract" | "factory", settings: PlannerSettings, seller: { accounting: number; brokerRelations: number }, owner: { ccLevel: number; customsCodeExpertise: number }): Economics
```

- Produces, in `chains.ts`:

```ts
export interface ChainStage { productId: number; via: "extract" | "factory"; planetTypeId: number | null; planets: number; unitsPerDay: number }
export interface ChainResult {
  productId: number;
  /** Planets for one final factory planet's output (or one extraction planet's), fractional. */
  planets: number;
  unitsPerDay: number;
  revenue: number; customs: number; fees: number; profit: number;   // per day, whole chain
  profitPerPlanet: number;
  stages: ChainStage[];            // final product first
  assumptions: Assumption[];
}
export function evaluateChains(index: ProductIndex, data: PiMarketData, extractEco: Economics, factoryEco: Economics): ChainResult[]
```

**Rules:**

- `listSetups`: an extraction spec for every (planet type, product) where the product is tier 1 and the planet type yields its raw, or tier 2 and yields the raws of both inputs; a factory spec at depth 1 for every tier 2, 3, 4 product and at depth 2 for every tier 3 product. `needsHightechPlanet` is true for tier 4.
- Prices (`PiPrice` fields): Instant sells at `buyPercentile` and buys at `sellPercentile`; Orders sells at `sellPercentile` and buys at `buyPercentile`. A needed price that is `null` (or a `null` `price`) makes the result `null`.
- Per day: `revenue = output × sell price`; `inputCost = Σ input × buy price`; `importTax = Σ input × importFee(tier, customsRate)`; `exportTax = output × exportFee(tier, customsRate)`; `fees` = Instant: `salesTax × revenue`; Orders: `(brokerFee + salesTax) × revenue + brokerFee × inputCost`; `profit = revenue − inputCost − importTax − exportTax − fees`.
- Extraction uses `eco.rate` for the fit and has no inputs. `assumptions` = `eco.assumed` filtered to those that apply to the setup's kind (`rate` and `lowsecTax` for extraction, `highsecTax` for factories).
- `economicsFor`: `resetDays`, `selling` from settings; fees from the seller's skills; extraction → `customsRate = settings.lowsecTax`, `rate = settings.lowsecRate × programFactor(resetDays)`, `assumed = ["rate", "lowsecTax"]`; factory → `customsRate = highsecRate(owner.customsCodeExpertise, settings.highsecOwnerTax)`, `assumed = ["highsecTax"]`.
- Hauling per reset: units per day × `volume` × `resetDays`. A product with `volume: null` counts as 0 m³.
- Chains follow the spec's recursive definition in "2. Make it all yourself": for each product of tier ≥ 2, planets per unit per day is the smaller of the best extraction setup that makes it directly (best planet type) and the depth-1 factory setup plus its inputs' own planets; a tier-1 product is always extraction. Only the final product meets the market (revenue and market fees on it alone, by the selling mode). Customs: every stage's product pays export where it is made and, if it feeds a factory, import there. One row per product of tier ≥ 2 whose chain can be completed and priced; `stages` lists every product in the chain with its fractional planets, scaled to one final planet's output.

- [ ] **Step 1: Write the failing tests** with Task 2's fixtures.

```ts
// setups.test.ts — the level-5 refined factory, by hand
const eco: Economics = { ccLevel: 5, resetDays: 3, selling: "instant", salesTax: 0.03375, brokerFee: 0.015, customsRate: 0.15, rate: 1500, assumed: ["highsecTax"] };
// prices: PA and PB sellPercentile 450 / buyPercentile 400; XAB sellPercentile 11_700 / buyPercentile 11_000
const r = evaluateSetup(factorySpec(XAB, 1), index, data, eco)!;
expect(r.outputPerDay).toBe(2640);
expect(r.revenue).toBe(29_040_000);
expect(r.inputCost).toBe(19_008_000);
expect(r.importTax).toBeCloseTo(1_267_200, 6);
expect(r.exportTax).toBeCloseTo(2_851_200, 6);
expect(r.fees).toBeCloseTo(980_100, 6);
expect(r.profit).toBeCloseTo(4_933_500, 6);
expect(r.haulInM3).toBeCloseTo(24_076.8, 6);
expect(r.haulOutM3).toBeCloseTo(5_940, 6);
expect(r.workingCapital).toBeCloseTo(57_024_000, 6);
expect(r.assumptions).toEqual(["highsecTax"]);
const o = evaluateSetup(factorySpec(XAB, 1), index, data, { ...eco, selling: "orders" })!;
expect(o.revenue).toBe(30_888_000);
expect(o.inputCost).toBe(16_896_000);
expect(o.fees).toBeCloseTo(1_759_230, 6);
expect(o.profit).toBeCloseTo(8_114_370, 6);
```

Also:
- extraction of `PA` at rate 1500, low-sec tax 0.10, `PA` buyPercentile 400, Instant: output 3840 per day, revenue 1_536_000, export tax 3840 × 40 = 153_600, fees 51_840, profit 1_330_560, no inputs, `assumptions` `["rate", "lowsecTax"]`;
- **Review Focus 1:** with `XAB`'s `buyPercentile` null the Instant result is `null` while the Orders result is not; with `PA`'s `price` null both factory results are `null`;
- `listSetups` on the fixture (planet types: one yielding `RA`+`RB`, one yielding `RC` only): extraction specs for `PA`, `PB`, `XAB` on the first and `PC` on the second, none for `XAC`; factory specs depth 1 for `XAB`, `XAC`, `SP2` and depth 2 for `SP2`; ids unique;
- `economicsFor`: factory for an owner with Customs Code Expertise 4 and owner tax 0.10 → `customsRate` 0.16; extraction with `resetDays: 14` → `rate` ≈ `1500 × 0.4074`;
- a losing setup returns a negative `profit`, not `null`.

`chains.test.ts`: for `XAB` (two planet types as above, so it can be extracted and refined on the first), the chain picks whichever of on-site extraction or factory-plus-two-extraction-planets needs fewer planets per unit, and the test computes both by hand from the Task 2 fits and asserts `planets`, `unitsPerDay`, `profit` and `profitPerPlanet` for the winner; for `SP2`, `stages` contains `SP2`, `XAB`, `XAC` and the processed goods under them, `planets` equals the sum of stage planets, and `customs` equals the hand sum of each stage's export and import fees; a product whose final price is missing has no row.

- [ ] **Step 2: Run** `npx vitest run tests/pi/planner` — expected: the two new files FAIL.
- [ ] **Step 3: Implement** both files.
- [ ] **Step 4: Run** `npm run typecheck && npm test` — expected: all pass.
- [ ] **Step 5: Commit.**

---

### Task 4: The characters' skills for the planner

**Files:**
- Modify: `src/lib/db/pi.ts`, `src/lib/pages/pi.ts`, `src/lib/pi/types.ts`
- Test: `tests/db/pi.test.ts`

**Interfaces — produces:**

```ts
// src/lib/pi/types.ts
export interface PlannerCharacter {
  id: number; name: string;
  /** Command Center Upgrades level, 0..5. */
  ccLevel: number;
  /** Colonies allowed: Interplanetary Consolidation + 1. */
  planets: number;
  customsCodeExpertise: number; accounting: number; brokerRelations: number;
}
// src/lib/pages/pi.ts
export function loadPlannerCharacters(): Promise<PlannerCharacter[]>   // every character, ordered by name
```

Skill type ids: Interplanetary Consolidation 2495, Command Center Upgrades 2505, Customs Code Expertise 33467, Accounting 16622, Broker Relations 3446. Levels come from `character_skills.active_level`; a missing skill is level 0.

- [ ] **Step 1: Write the failing tests** in `tests/db/pi.test.ts`: two characters seeded with the helpers the other `tests/db` files use; one with all five skills at given levels (Interplanetary Consolidation 5 → `planets: 6`), one with no PI skills at all (`ccLevel: 0`, `planets: 1`, the rest 0); the result is ordered by name and carries no token or scope fields; with no characters it is `[]`.
- [ ] **Step 2: Run** `npx vitest run tests/db/pi.test.ts` — expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run typecheck && npm test` — expected: all pass.
- [ ] **Step 5: Commit.**

---

### Task 5: The Planner tab

**Files:**
- Create: `src/app/pi/PiPlanner.tsx` (client: settings state, derived tables), `src/app/pi/PlannerSettingsBar.tsx`, `src/app/pi/SetupsTable.tsx`, `src/app/pi/SetupPanel.tsx`, `src/app/pi/ChainsTable.tsx`, `src/lib/pi/planner/view.ts` (pure: which characters are selected, the seller, rows for the tables)
- Modify: `src/app/pi/page.tsx` (the Planner tab's content), `src/app/globals.css`, `README.md` (the PI entry)
- Test: `tests/pi/planner/view.test.ts`, `tests/components/pi-planner.test.tsx`

**Interfaces:**
- Consumes: everything above; `PiMarketData`; `PlannerCharacter`; piece 1's `piCellPrice` and unit formatters in `src/lib/pi/format.ts`; the docked-panel pattern and classes of `PiPanel.tsx`.
- Produces: `<PiPlanner market={PiMarketData} characters={PlannerCharacter[]} />`, and in `view.ts`:

```ts
export function selectedCharacters(all: PlannerCharacter[], settings: PlannerSettings): PlannerCharacter[]
// settings.characterIds when set (unknown ids ignored); otherwise those with ccLevel >= 4
export function sellerOf(selected: PlannerCharacter[], settings: PlannerSettings): PlannerCharacter | null
// settings.sellerId if selected; otherwise the lowest salesTax + brokerFee, ties by name
export interface PlannerTables { setups: SetupResult[]; skippedForPrice: number; chains: ChainResult[]; owner: { ccLevel: number; customsCodeExpertise: number } | null }
export function buildTables(market: PiMarketData, selected: PlannerCharacter[], seller: PlannerCharacter | null, settings: PlannerSettings): PlannerTables
// owner = highest ccLevel among the selected, then highest Customs Code Expertise (the tables show the owner's best case);
// setups sorted by profit descending; null results counted in skippedForPrice
```

**Behaviour** (the spec's "Settings" and "5. The page" are the authority):

- The Planner tab renders `<PiPlanner>`; when `market.products` is empty it shows piece 1's loading card text instead.
- Settings bar: Reset (number, days), Selling (Instant / Orders), Seller (select: "Lowest fees (Name)" plus each selected character), Low-sec extraction rate with the word "assumed", Low-sec customs tax and High-sec owner tax as percentages each marked "assumed", and a Characters group of checkboxes (name, planets, command-centre level). `inputs`, `maxJumps` and `shareCap` are not shown in Stage A. A "Reset to defaults" button. Stored under local-storage key `pi.planner` through `parseSettings`, read after hydration.
- A one-line summary under the bar: "N characters · P planets · seller Name (sales tax x%, broker y%) · high-sec customs z% for Name" — z is the owner's rate.
- "What to make": columns Setup (Extract / Factory), Product (with icon), From (extraction: the planet type; factory: "processed → refined" etc. from `PI_TIER_LABELS`, lower-cased), Profit per day, Hauling per reset ("8,700 m³ in · 5,940 m³ out"; extraction shows out only), Setup cost. Sorted by profit descending by default; clicking a numeric header sorts by it. Top 15 rows with a "Show all N" control. A row resting on `rate` is marked with an asterisk and the footnote "* rests on the assumed extraction rate"; negative profits are shown as negative, in the design system's "bad" colour, not hidden. Under the table: "N setups left out: a price is missing" when `skippedForPrice > 0`.
- Clicking a row opens the docked panel: the buildings in words ("22 Advanced Industry Facilities, 1 launchpad, 2 storage · setup 13.3M ISK", extraction adds "16 heads on 2 extractor units"); inputs and outputs per day with units and names; one line of arithmetic that sums to the row's profit ("Revenue 29.04M − inputs 19.01M − import tax 1.27M − export tax 2.85M − fees 0.98M = 4.93M per day"); hauling per reset; working capital for factories; and the assumptions in words ("Assumes 10% low-sec customs tax and 1,500 per head per hour (3-day program)").
- "Make it all yourself": columns Product, Planets (one decimal), Profit per day, Per planet per day; sorted by per planet descending; top 10 with "Show all"; clicking a row opens the panel with the stages ("0.4 planets extracting Water on Gas …").
- With no characters selected: "Select at least one character to rank setups." and no tables.
- CSS: `pi-`-prefixed rules only, existing tokens, tables in the app's existing table style (look at `src/app/wallet/WalletTables.tsx` and the queue table).

- [ ] **Step 1: Write the failing tests.**

`view.test.ts`: default selection is `ccLevel >= 4`; explicit ids override and ignore unknown ids; the seller defaults to the lowest combined fee and respects a valid `sellerId`, falling back when the id is not selected; `buildTables` sorts by profit descending, counts a missing-price setup in `skippedForPrice` (Review Focus 1), uses the best owner, and returns empty tables with `owner: null` for no selected characters (Review Focus 3).

`pi-planner.test.tsx` (hand-built market from Task 2's fixtures with prices, two characters at level 5 and one at level 1):
- the summary line names the seller and the planet total of the default selection (the level-1 character is not ticked);
- the setups table lists the highest-profit setup first and marks an extraction row with the asterisk and footnote;
- switching Selling to Orders changes the top row's profit to the Orders figure;
- clicking a row opens the panel, whose arithmetic line's parts sum to the row's profit;
- unticking every character shows "Select at least one character to rank setups.";
- **Review Focus 2:** with `localStorage["pi.planner"] = "{broken"` and again with `{"resetDays":99,"lowsecTax":-3,"sellerId":424242}`, the page renders with the defaults (Reset 3, tax 10%) and the default seller;
- **Review Focus 5:** with prices that make every setup lose money, the rows are still listed with negative profits;
- with one product's price missing, "1 setup left out: a price is missing" (or the right count) is shown;
- a stored valid setting (`{"selling":"orders"}`) is applied after mount; a `renderToString` render with it stored still shows Instant.

- [ ] **Step 2: Run** the two test files — expected: FAIL.
- [ ] **Step 3: Implement.** Keep `PiPlanner.tsx` to state and composition; tables and panel in their own files. Derive the tables with `useMemo` on (market, settings, characters).
- [ ] **Step 4: Run** `npm run typecheck && npm test && npm run build` — expected: all pass; the build lists `/pi`.
- [ ] **Step 5: Commit.**

---

### Task 6: Check against live prices, then deploy

Done by the session lead.

- [ ] **Step 1:** In a throwaway database with the full game data and live Fuzzwork prices, run `buildTables` for the four characters' real skills in both selling modes and read the top ten setups and chains for sense: building counts within budget, no absurd profits, Instant below Orders, extraction figures moving with the rate.
- [ ] **Step 2:** Look at the Planner tab in a local production build at desktop and phone widths.
- [ ] **Step 3:** Merge to `main`, push, deploy (`deploy/ansible`, `--tags eve`, host 10.5.5.151), confirm containers healthy and `/pi` answering.
