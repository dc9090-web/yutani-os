# PI market — design

Date: 23 December 2026. First of three pieces for Planetary Interaction (PI) in Yutani OS.

## Intent

The owner runs four characters (Faster Than-Light, Faster Than-Ever, Reacher-9, Lana C) with 21
planets between them and wants to earn the most ISK from PI: low-sec extraction near Jita, factory
planets in high-sec, everything sold in Jita, tended every 2–3 days.

The whole feature is three pieces, built in this order:

1. **PI market** (this document): a "PI" menu item, a map of every PI product with live Jita prices,
   and a price breakdown for each product.
2. **PI planner** (later, its own design): what to make on which planets for the most ISK, and a
   shortlist of low-sec systems near Jita.
3. **PI colonies** (later, its own design): the characters' real colonies and extractor timers.

Piece 1 is useful alone: it answers "what is each PI product worth, what goes into it, and what can
my planet types make". It also lays the data the planner needs, so the game data is imported once
and the characters log in again once.

The owner's two references:

- <https://evehelper.pages.dev/> — products in five tier columns with a price on each; click one to
  see its inputs and outputs; toggle the eight planet types to see what they can make.
- <https://market.fuzzwork.co.uk/> — per-product buy and sell figures.

## Goals

- "PI" in the navigation, opening `/pi`.
- All 83 PI products (15 raw, 15 processed, 24 refined, 21 specialized, 8 advanced; counts come from
  the game data, not from this list) shown in five tier columns with a Jita price on each.
- Clicking a product highlights what it is made from and what it is used in, and opens a panel with
  its price breakdown and recipe.
- Toggling planet types dims the products those planets cannot produce.
- Prices refresh hourly with the existing price job.
- The app asks EVE for the planets permission from now on, and tells the owner which characters
  still need to log in again to grant it.

## Non-goals

- Any profit calculation, ranking or recommendation (piece 2).
- Reading or showing colonies (piece 3). Piece 1 only asks for the permission.
- The Android app. PI is web-only for now.
- Regions other than Jita's. One market.
- evehelper's green/yellow/red price colouring and its per-m³ price modes.
- Individual market orders or price history.

## Anti-goals

- A price shown as zero or as current when there is none or it is stale. No price means a dash; the
  page says when prices were last refreshed.
- The price job doing noticeably more work for owned items than today.
- A character whose token lacks the new permission failing to sync anything else.

## Constraints (how the app works today)

- Next.js app with server components; a separate worker runs the sync jobs; Postgres.
- Game data comes from CCP's JSONL zip (`src/lib/sde/`). Tables are declared in `ddl.ts` and
  `tables.ts`, built in a staging schema and swapped in wholesale. Nothing may reference `sde_*`
  tables with foreign keys or views.
- The zip holds what PI needs (checked against build 3484357):
  - `planetSchematics.jsonl` — `{_key, cycleTime, name, pins[], types[{_key, isInput, quantity}]}`
  - `mapPlanets.jsonl` (51 MB) — `{_key, solarSystemID, typeID, celestialIndex, …}`
  - `mapStargates.jsonl` — `{_key, solarSystemID, destination{solarSystemID}, …}`
- Jita prices come from Fuzzwork's aggregates (`src/lib/market/fuzzwork.ts`), for The Forge region,
  for the "types of interest" (`interest.ts`): what the characters own, fit and trade. Only
  `sell.min` and `buy.max` are kept, in `market_prices`. The same response also carries, per side,
  `percentile` (the 5% price), `volume` and `orderCount`, as JSON strings.
- ESI scopes are the `SCOPES` list in `src/lib/auth/sso.ts`. A stored token never gains scopes;
  `hasScope()` lets jobs skip what a character has not granted.
- Tabs with a page title are the `Tabs` component (`src/app/components/Tabs.tsx`); the active tab
  lives in the URL hash. Navigation is `src/config/nav.ts`.

## Approaches

**Prices**

1. *Extend the Fuzzwork aggregates call* — chosen. The app already makes it; the extra figures are
   in the same response. Cost: seven columns and 83 more type ids in a request that already carries
   thousands.
2. *ESI region orders* — every individual order, but about 370 pages per refresh. Far more work for
   detail nobody asked for.

**Page shape**

1. *Tier-column map with a side panel* — chosen. It shows how products feed each other, which is why
   the owner pointed at evehelper, and the panel gives the Fuzzwork figures without leaving the page.
2. *Sortable table* — quicker to build, but hides the relationships.

**Game data**

Only one sensible way: add the files to the existing import. A hand-written recipe table would go
stale and duplicate what CCP publishes.

The owner approved the map layout and left the technical choices to the builder; the choices above
and under "Design" are the designer's calls, not decisions the owner made.

## Design

### 1. Game data

Four new tables, added to the existing import (names are the builder's to adjust to the file's
conventions):

| Table | Columns | From |
|---|---|---|
| `sde_planet_schematics` | `id`, `name` (English), `cycle_time` (seconds) | `planetSchematics` |
| `sde_planet_schematic_types` | `schematic_id`, `type_id`, `is_input`, `quantity` | `planetSchematics.types` (fan-out) |
| `sde_planets` | `id`, `solar_system_id`, `type_id`, `celestial_index` | `mapPlanets` |
| `sde_stargates` | `id`, `solar_system_id`, `destination_system_id` | `mapStargates` |

`sde_planets` and `sde_stargates` are not read by piece 1. They are imported now so the game data is
re-imported once, not again for piece 2.

**Which planet type yields which raw resource** is not a file of its own. The 40 extractor types
(group 1026 "Extractors") each belong to one planet type and harvest one resource, and both facts
are already imported in `sde_type_attributes`: `harvesterType` (attribute 709) is the resource and
`planetRestriction` (attribute 1632) is the planet type. Derive the mapping from those; it gives
exactly five resources per planet type (Barren: Aqueous Liquids, Base Metals, Carbon Compounds,
Micro Organisms, Noble Metals). The `planetRestriction` values are the same type ids
`mapPlanets.typeID` uses, so piece 2 can join on them. No constant table.

Every non-raw product is the output of exactly one schematic, and every input is itself a PI
product, so "the recipe" of a product is unambiguous.

A product's **tier** comes from its group: the three raw-resource groups are Raw; "Basic Commodities
- Tier 1" is Processed; "Refined Commodities - Tier 2" is Refined; "Specialized Commodities - Tier
3" is Specialized; "Advanced Commodities - Tier 4" is Advanced.

The live database gets the new tables without a manual step: the `sde-update` job imports again when
any table in `SDE_TABLES` is empty or missing, and the deploy restarts the worker, whose global jobs
are due at once. Adding the four tables to the table lists is enough. `deploy/README.md` still says
a forced `npm run sde:import` is needed; correct that in the same change.

### 2. Prices

- `market_prices` gains six nullable columns: the 5% price, the volume and the order count, for the
  sell side and the buy side.
- It also gains a Jita timestamp, written only when Fuzzwork returns that type. The existing
  `updated_at` cannot say how fresh a Jita price is: the hourly ESI upsert and
  `touchMissingJitaPrices` both set it without a Jita price arriving.
- `src/app/api/market/prices/route.ts` is a second caller of the parser and the upsert; it carries
  the new fields too.
- The Fuzzwork parser keeps those fields. The same rules as today apply: strings are parsed, a
  non-positive or missing value is NULL, a type missing from the response is skipped and never
  blanks a stored price.
- The types of interest gain every published PI product (the five tier groups above).
- Nothing else about the job changes: hourly, The Forge region, a Fuzzwork failure is a warning.

### 3. The permission

- Add `esi-planets.manage_planets.v1` to `SCOPES`. Despite its name it is the scope that reads a
  character's colonies; nothing in this piece calls a planets endpoint.
- `/pi` shows a notice naming each character whose stored token lacks the scope, with a link
  to `/auth/start` (authorising is not per character: the owner picks the character at EVE). The
  app's existing notices cover only a rejected token, so this missing-scope notice is new. No notice when all have it.
- Update the scope count and list wherever the docs state them (`deploy/README.md`, `README.md`).
  The owner must also enable the scope on the EVE developer application; say so in the deploy notes
  and in the hand-over.

### 4. The page

`/pi`, with "PI" added to the navigation after Wallet. Title "PI" with three tabs in the page head:
**Market**, **Planner**, **Colonies**. Planner and Colonies each show one card saying the view is
coming; no fake data.

Market tab:

```
PI                                            [ Market | Planner | Colonies ]
Prices: Sell · Buy · Split     Planets: [Barren][Gas][Ice][Lava][Oceanic][Plasma][Storm][Temperate]
Jita prices as of 14:05

RAW          PROCESSED     REFINED          SPECIALIZED      ADVANCED
Aqueous 3.37 Bacteria  437 Biocells  11.2k  Robotics  85.9k  Broadcast Node 2.04M
Base Met 3.0 Biofuels  400 Coolant   11.7k  Condensates 57k  Nano-Factory   1.19M
…            …             …                …                …

┌ Coolant — Refined ─────────────────────────────────────────┐
│ Sell 11,700   Buy 10,900   Spread 6.8%                      │
│ 5% sell 11,750 · 5% buy 10,850                              │
│ On market: 1.2M units to buy (48 orders) · 3.4M wanted (61) │
│ Made from: Electrolytes ×40, Water ×40 → 5 per hour         │
│ Used in: Condensates, Supercomputers, …                     │
│ 0.75 m³ per unit                              Fuzzwork ↗    │
└─────────────────────────────────────────────────────────────┘
```

Behaviour:

- **Columns.** Five, in tier order, products alphabetical within a column. Each cell: icon, name,
  price in the app's short ISK format (`iskShort`). Icons follow the pattern the other pages use:
  an `<img>` from `images.evetech.net/types/{id}/icon` with the `yo-tile` class.
- **Price mode.** Sell (lowest sell order, the default), Buy (highest buy order) or Split (their
  midpoint). Changes the number in every cell. Split needs both; otherwise a dash.
- **Selecting a product.** Marks it selected, highlights its direct inputs and the products it is
  directly used in (two distinct treatments), and opens the panel. Clicking it again, or pressing
  Escape, clears the selection. Names in the panel's "Made from" and "Used in" lines select that
  product.
- **Planet toggles.** All eight on by default. A product is *producible* when it is a raw resource
  one of the enabled planet types yields, or when every input of its recipe is producible. Products
  that are not producible are dimmed but stay clickable. Turning every planet off dims everything.
- **Panel.** Sell and buy price, spread as a percentage of the sell price, the 5% prices, units and
  order count on each side, the recipe (inputs with quantities, output quantity and cycle time),
  what it is used in, volume per unit, and a link to the product's page on Fuzzwork. Raw resources
  have no recipe; the panel lists the planet types that yield them instead.
- **Freshness.** One line with the oldest Jita timestamp among the PI prices shown. A product with no price shows
  a dash everywhere.
- **State.** Price mode and planet toggles are remembered in the browser (local storage). The
  selected product is not.
- **Layout.** Follows the app's design system (cards, tokens, type). On a narrow screen the five
  columns may scroll sideways; the panel goes below the map.

Structure: the page is a server component that loads products, recipes, the planet-type mapping and
prices in one loader under `src/lib/pages/`, and hands a plain data object to one client component
that owns selection, toggles and price mode. The producibility rule and the input/output lookups are
pure functions in `src/lib/`, tested without a browser.

## Testing

Following the repo's existing patterns (vitest, fakes for side effects, the mini SDE fixture):

- Import: the new tables' mappers, including the schematic fan-out; the mini fixture gains a few
  schematics, planets and stargates.
- Fuzzwork parser: the six new fields, string and zero shapes, missing sides.
- Types of interest includes the PI products.
- Producibility and relations: single planet type, all off, a product needing two planet types.
- The loader against the test database; the client component's selection, toggles and price mode.
- `hasScope` notice: shown for a character without the scope, absent when all have it.

## Left to the builder

- Table, column and file names; SQL shapes.
- The exact highlight and dim treatments, within the design system.
- The Fuzzwork per-type URL (verify the live site's path before linking).

## Hand-over notes for the owner

- Enable `esi-planets.manage_planets.v1` on the EVE developer application before the deploy.
- After the deploy, log in again with each of the four characters.
