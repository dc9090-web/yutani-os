# PI Colony Templates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Copy template button on every planner setup and every planned planet that puts an EVE colony template for that exact setup on the clipboard.

**Architecture:** The planner's `Fit` gains the per-product facility counts it already computes. A pure generator under `src/lib/pi/template/` lays the buildings on a hex grid, links them in a tree to the centre, routes the goods and serialises EVE's JSON. The market loader supplies each planet type's building type ids. A small client button copies the text.

**Tech Stack:** TypeScript with `.js` import suffixes, Next.js client components, vitest + Testing Library, `pi-` CSS classes in `src/app/globals.css`.

**Spec:** `docs/superpowers/specs/2026-12-24-pi-templates-design.md`

## Global Constraints

- `src/lib/pi/template/` is pure and client-safe: no `pg`, no clock, no randomness; the same input always gives the same text.
- The JSON keys and their meaning are exactly the spec's "What EVE's template is". `S` on a factory is the **type id of what it makes**, not a schematic id. Buildings are numbered from 1.
- Constants, verbatim: grid step `0.0125` rad; centre `La = Math.PI / 2`, `Lo = Math.PI`; `Diam` `8160.0` (the text must read `8160.0`, not `8160`); extractor route `Q` = heads × `3000`; link capacity `1250` m³ an hour at level 0, doubling per level; hub capacities from `BUILDING.launchpad.capacity` and `BUILDING.storage.capacity` in `planner/rules.ts`.
- `La` and `Lo` are written with 5 decimals.
- A template's building counts equal the fit's `buildings` exactly (ECUs, factories of each kind, launchpads, storage) and its heads sum to `buildings.heads`.
- No two buildings closer than 0.0120 rad (great-circle angle). Every route's consecutive buildings are linked. No route repeats a building.
- Page wording is the spec's "What the owner sees", verbatim.
- No new npm dependency. Existing planner figures must not change: the whole existing suite stays green untouched except where a test lists `Fit` or `PiMarketData` fields exhaustively.

## Review Focus

- **A fit with several hubs.** Bought inputs and final product are spread over the hubs in proportion to capacity; every hub is linked. Tested in Task 1.
- **An extraction fit to a refined product** (two processed goods from different raws, then an advanced stage). Intermediate goods go through the centre; raws reach only the factories that use them. Tested in Task 1.
- **A planet type with no High-Tech Production Plant.** `templateFor` returns null for a setup that needs one; the UI swaps to Barren before asking. Tested in Tasks 1 and 2.
- **The clipboard refusing.** The button says "Copy failed" and does not throw. Tested in Task 2.
- **A setup with no fit or a product missing from the index.** No button, no crash. Tested in Task 2.

---

### Task 1: The generator

**Files:**
- Modify: `src/lib/pi/planner/fit.ts` (`Fit.facilities`), `src/lib/pi/types.ts` (`PiBuildingTypes`, `PiMarketData.buildings`), `src/lib/db/pi.ts` (one query), `src/lib/pages/pi.ts` (`loadPiMarket` fills `buildings`)
- Create: `src/lib/pi/template/grid.ts`, `layout.ts`, `template.ts`
- Test: `tests/pi/template/grid.test.ts`, `layout.test.ts`, `template.test.ts`; extend `tests/pi/planner/fit.test.ts`, `tests/pages/pi.test.ts`, `tests/db/pi.test.ts`

**Interfaces:**
- Produces:

```ts
// planner/fit.ts — added to Fit
/** Facilities by what they make, the final product first, then its inputs in recipe order. Empty when nothing is processed. */
facilities: { typeId: number; kind: "basic" | "advanced" | "hightech"; count: number }[];

// types.ts
export interface PiBuildingTypes { ecu: number; basic: number; advanced: number; /** null where the planet type has none */ hightech: number | null; storage: number; launchpad: number }
// PiMarketData gains:
/** Building type ids by planet type id. */
buildings: Record<number, PiBuildingTypes>;

// db/pi.ts
/** Published colony buildings (groups 1028, 1029, 1030, 1063) with the planet type each is built on (attribute 1632). */
export async function getPiBuildingRows(): Promise<{ typeId: number; groupId: number; name: string; planetTypeId: number }[]>;

// template/grid.ts
export const GRID_STEP = 0.0125;
/** The n-th place of the spiral, n from 0 (the centre): its ring and axial hex coordinates. */
export function hexAt(n: number): { ring: number; q: number; r: number };
export function positionOf(hex: { q: number; r: number }): { la: number; lo: number };
/** Great-circle angle between two positions, in radians. */
export function angleBetween(a: { la: number; lo: number }, b: { la: number; lo: number }): number;
/** The spiral index of the first neighbour one ring closer to the centre; null for the centre. */
export function parentOf(n: number): number | null;

// template/layout.ts
export type PinRole = "storage" | "launchpad" | "basic" | "advanced" | "hightech" | "ecu";
export interface LayoutPin { role: PinRole; /** what a factory makes, or the raw an ECU extracts */ typeId: number | null; heads: number; la: number; lo: number; /** 1-based number of the pin it links to; null for the centre */ parent: number | null }
export interface LayoutRoute { path: number[]; typeId: number; quantity: number; unitsPerHour: number }
export interface Layout { pins: LayoutPin[]; routes: LayoutRoute[]; links: { a: number; b: number; level: number }[] }
export function layoutFor(fit: Fit, productId: number, index: ProductIndex, ratePerHeadHour: number): Layout | null;

// template/template.ts
export const TEMPLATE_DIAMETER = 8160;
export interface TemplateInput { name: string; ccLevel: number; planetTypeId: number; productId: number; fit: Fit; index: ProductIndex; buildings: PiBuildingTypes; ratePerHeadHour: number }
/** EVE's template text, or null when the layout cannot be made or the planet type lacks a building the fit needs. */
export function templateFor(input: TemplateInput): string | null;
```

Rules the signatures leave open (the spec's "The layout" is binding; these pin its details):
- `Fit.facilities`: built in `toFit` from the stages that run a facility; each such stage must carry the type id it makes (add it to the private `Stage`). `fitExtraction` and `fitFactory` set it. Counts are the candidate's counts.
- Spiral order within a ring: start at axial `(ring, 0)` … any fixed order is fine, as long as `hexAt` is deterministic, covers each hex once, and ring r has 6r places. Hex to position: `x = GRID_STEP × (q + r/2)`, `y = GRID_STEP × (√3/2) × r`, `la = π/2 + y`, `lo = π + x`.
- Pin order and roles: spec "Order". Hubs: centre first, then remaining launchpads, then remaining storage.
- Stage order for factories: `fit.facilities` order (final product first).
- A type is "made here" when it is in `fit.facilities` or `fit.headsByRaw`. The final product is `productId`.
- Hub assignment for a stage's factories: walk the hubs in pin order with weights = capacity; factory i of n gets the hub whose cumulative capacity share first exceeds `(i + 0.5) / n`.
- Route `quantity`: recipe quantity per cycle. `unitsPerHour`: quantity × 3600 / the consuming or producing factory's recipe `cycleSeconds`; for an ECU, heads × `ratePerHeadHour` × 2.
- Path: source up its parents to the centre, then down to the destination; drop the shared tail so no building repeats (source and destination under the same ring-1 branch meet at their lowest common ancestor).
- Link level: spec "Link level", using `PiProduct.volume`; a missing volume counts as 0.
- `templateFor` text: `JSON.stringify` of `{ CmdCtrLv, Cmt, Diam, L, P, Pln, R }` in that key order, pins as `{ H, La, Lo, S, T }`, links `{ D, Lv, S }` with `S` the parent, routes `{ P, Q, T }`; then the `Diam` value rewritten to `8160.0`. `La`/`Lo` via `Number(x.toFixed(5))`.
- `layoutFor` returns null when a facility's product has no recipe in the index.

- [ ] **Step 1: Failing fit tests:** `fitExtraction` for a processed product lists one `basic` entry with the fit's basic count; for a refined product an `advanced` entry first, then two `basic` entries summing to `buildings.basic`; `fitFactory` depth 1 one entry; depth 2 the specialized product's `advanced` entry then its refined inputs', summing to `buildings.advanced`.
- [ ] **Step 2: Implement `Fit.facilities`.** Run `npm test -- tests/pi/planner`: pass, with no other expectation changed.
- [ ] **Step 3: Failing `grid.test.ts`:** `hexAt(0)` is the centre; places 1–6 are ring 1, 7–18 ring 2, 19–36 ring 3; the first 61 places are distinct; every pair of the first 61 positions is at least 0.0120 rad apart and each place's `parentOf` is exactly one ring closer and within 0.0126 rad; `parentOf(0)` is null.
- [ ] **Step 4: Implement `grid.ts`.** Run: pass.
- [ ] **Step 5: Failing `layout.test.ts`** on a small index (two raws, two processed, one refined, one specialized, with volumes): an extraction-to-processed fit with one launchpad (ECU → centre route with Q heads × 3000; each basic factory one input route from the centre with Q = recipe input quantity and one output route to a hub with Q = recipe output quantity); an extraction-to-refined fit (raws reach only their own factories; processed goods go to the centre and from it to the advanced factories; only the refined product goes to hubs); a factory fit with two launchpads and one storage (inputs and output spread 12:10:10 by capacity, every hub linked, every hub on some route); heads split 10, 10, 4 for 24 heads; every route's consecutive pins are linked and no pin repeats; pin counts by role equal `fit.buildings`; a link carrying more than 1250 m³ an hour has level 1 and one carrying more than 2500 has level 2 (build the case with large volumes); a facility whose product has no recipe gives null.
- [ ] **Step 6: Implement `layout.ts`.** Run: pass.
- [ ] **Step 7: Failing `template.test.ts`:** the text parses as JSON with exactly the keys `CmdCtrLv, Cmt, Diam, L, P, Pln, R`; it contains `"Diam":8160.0`; pin `T` values come from the planet's building types by role; `S` is the made type id on factories, the raw on ECUs, null on hubs; `H` is the heads on ECUs and 0 elsewhere; every `La`/`Lo` has at most 5 decimals; link and route numbers are 1-based and within range; a fit needing high-tech plants on a planet type whose `hightech` is null gives null; the same input twice gives the same text. One snapshot of a whole small template.
- [ ] **Step 8: Implement `template.ts`.** Run: pass.
- [ ] **Step 9: Loader.** Failing tests: `getPiBuildingRows` returns the fixture's buildings with planet types; `loadPiMarket().buildings` maps each planet type to its six ids, `basic`/`advanced`/`hightech` told apart by the name ending (`Basic Industry Facility`, `Advanced Industry Facility`, `High-Tech Production Plant`), `hightech` null where absent; empty object when the game data has no recipes. If the SDE fixture zip lacks these building types, insert rows in the test as `tests/pages/pi-colonies.test.ts` does rather than rebuilding the fixture. Implement. Run `npm test -- tests/pages tests/db/pi.test.ts`.
- [ ] **Step 10: Whole suite, `npm run typecheck`, then commit** `PI templates: lay a setup out as an EVE colony template`.

---

### Task 2: The buttons

**Files:**
- Create: `src/app/pi/CopyTemplate.tsx`, `src/app/pi/template-for.ts`
- Modify: `src/lib/pi/planner/settings.ts` (`factoryPlanetTypeId`), `src/app/pi/PlannerSettingsBar.tsx`, `src/app/pi/SetupsTable.tsx`, `src/app/pi/PlanSection.tsx`, `src/app/pi/PiPlanner.tsx`, `src/app/globals.css`, `README.md` (PI row: one sentence)
- Test: `tests/components/pi/CopyTemplate.test.tsx`, `tests/components/pi/template-for.test.ts`; extend `tests/pi/planner/settings.test.ts`, `tests/components/pi/PlanSection.test.tsx`, the setups table's test

**Interfaces:**
- Consumes: Task 1's `templateFor`, `PiBuildingTypes`, `PiMarketData.buildings`, `Fit.facilities`.
- Produces:

```ts
// settings.ts — PlannerSettings gains
/** The planet type factory templates are written for. Default 2016 (Barren). */
factoryPlanetTypeId: number;

// template-for.ts
export const BARREN = 2016;
/** The planet type a setup's template is for: its own for extraction; for a factory the chosen one, or Barren when it needs high-tech plants the chosen type lacks. */
export function templatePlanet(spec: SetupSpec, chosen: number, buildings: PiMarketData["buildings"]): number;
/** "Yutani · Extract Coolant · Gas · L5" */
export function templateName(spec: SetupSpec, index: ProductIndex, planetTypes: PiPlanetType[], planetTypeId: number, ccLevel: number): string;
/** The template text for a result at a command center level, or null when it cannot be made. */
export function templateOf(result: SetupResult, market: PiMarketData, index: ProductIndex, settings: PlannerSettings, ccLevel: number, ratePerHeadHour: number): string | null;

// CopyTemplate.tsx
/** A button that copies `text()` when pressed. Null text or a refused clipboard reads "Copy failed". */
export function CopyTemplate(props: { text: () => string | null; label: string }): JSX.Element;
```

Details:
- `CopyTemplate`: `navigator.clipboard.writeText`; states "Copy" → "Copied" (2 s) or "Copy failed" (2 s); `aria-label` is `label` (`Copy template: ${template name}`); the click does not select the row (`stopPropagation`). The text is built on click, not on render.
- `SetupsTable`: last column header `Template`; a button per row. It needs `market`, `settings`, the command center level and the rate the table's results were computed with: pass them from `PiPlanner`, which already holds them (find how it builds the tables in `planner/view.ts`).
- `PlanSection`: a button on every planet row with a setup, using that planet's character's command center level and, for an extraction planet, its planet type; in "Make it all yourself" mode each planet's own result is used the same way.
- Settings bar: a `Factory planets` select of `market.planetTypes`; `parseSettings` accepts a positive integer and falls back to 2016.
- The note under "What to make" is the spec's sentence, verbatim.
- On a phone the button stays visible in the row's stacked layout (follow how the table's other cells use `data-label`).

- [ ] **Step 1: Failing `template-for.test.ts` and settings tests:** planet for extraction is the spec's own; for a factory the chosen one; for a high-tech setup with Gas chosen, Barren; with Temperate chosen, Temperate; names for both kinds; `templateOf` null when the product is missing from the index; settings default 2016, round-trip, bad value falls back.
- [ ] **Step 2: Implement** `template-for.ts` and the setting. Run: pass.
- [ ] **Step 3: Failing `CopyTemplate.test.tsx`:** press copies the text and shows "Copied", then "Copy" again after 2 s (fake timers); a rejected `writeText` shows "Copy failed"; null text shows "Copy failed" and never calls the clipboard; the press does not bubble to a parent click handler.
- [ ] **Step 4: Implement `CopyTemplate.tsx`.** Run: pass.
- [ ] **Step 5: Failing table and plan tests:** every shown row of "What to make" has a `Copy template: …` button and pressing one writes text that parses as JSON whose `Cmt` names the row's product and whose pin count equals the row's fit; the select changes `Pln` for a factory row; each planned planet with a setup has a button; the note is present.
- [ ] **Step 6: Implement** the table, plan and settings-bar changes and the CSS. Run `npm test -- tests/components tests/pi` and `npm run typecheck`: pass.
- [ ] **Step 7: Look at it.** Production build against the `eve_test` database seeded as Task 4 of the colonies work did (see the scratchpad report path your dispatch gives), `/pi` → Planner at 1440 px and 390 px: the column, the button states, the select, the note. Copy one extraction and one factory template through the page (read the clipboard in Playwright with `context.grantPermissions(['clipboard-read','clipboard-write'])`) and save both texts in the scratchpad. Stop the server by its PID.
- [ ] **Step 8: Whole suite, `npm run build`, README, then commit** `PI templates: a copy button on every setup and planned planet`.
