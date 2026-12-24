# PI in the Android app — design

Date: 24 Dec 2026. Approved in conversation by the owner ("go ahead with your suggestions").

## Intent

The owner runs Planetary Interaction on four characters and has a PI page on the site (Market,
Planner, Colonies, colony templates). The Android app has none of it. He wants the PI work on his
phone, in an updated APK. The phone's main jobs: see which colonies need a reset and when, glance
at Jita prices, and read the plan he set up on the site.

## Goals

- A seventh section, **PI**, after Wallet, with three tabs: Market, Planner, Colonies.
- The phone shows the same plan the site shows: planner settings move from the browser to the server.
- Works offline from the phone's copy like every other section.
- A signed release APK, version 0.2.0 (versionCode 6).

## Non-goals

- Changing planner settings, choosing systems, or entering scan readings on the phone.
- Copy-template buttons on the phone (templates are pasted into the EVE client on a PC).
- The Market tab's planet-type toggles (they need the producibility calculation on the phone).
- Any ESI call or any write from the phone.

## Anti-goals

- A second copy of the planner model in Kotlin. The app's rule stands: it computes nothing the site
  computes and shows the strings the API sends. The only exceptions are things that depend on the
  current time.
- A phone plan that differs from the site's plan.
- Sideways scrolling inside a screen (it fights the section pager).

## Approaches considered

1. **Read-only, server-computed (chosen).** Three new `/api/v1` resources carry finished view
   objects; planner settings are saved on the server so the API can compute the owner's plan.
   Fits the app's design; moderate work.
2. **Interactive planner on the phone.** Port the model to Kotlin. Several times the work, two
   models to keep in step, breaks the app's rule. Rejected.
3. **Colonies and Market only.** Avoids moving settings to the server, but leaves the plan off the
   phone. Rejected: the owner asked for all of it.

## Site changes

### Planner settings on the server

- New table `pi_planner_settings`: a single row (`id = 1`), `settings jsonb NOT NULL`,
  `updated_at timestamptz`. No row means the defaults.
- `GET`-less web route `PUT /api/pi/settings` (same session protection as `/api/pi/observations`):
  body is a settings object; it is passed through `parseSettings` and stored; a body of `null`
  deletes the row (Reset). Answers the stored, parsed settings.
- The PI page loads the stored settings on the server and passes them to `PiPlanner` as its initial
  settings, so there is no flash of defaults. Every change is saved with the PUT. A failed save
  shows a short "Settings not saved" notice and keeps the change on screen.
- One-time carry-over: when the server has no row and the browser's `pi.planner` local-storage
  entry exists, the page uploads it once, then removes the local entry. After that local storage
  is not used for planner settings. (The Market tab's Sell/Buy/Split choice stays in the browser.)

### API resources (all read-only, under the existing `/api/v1` auth)

Additive; `API_VERSION` stays 1. Each is in the sync list, so the phone holds them offline.
Every figure is sent as a finished string in the site's own formats (`piMoney`, `piCellPrice`,
`piUnits`, `piPercent` and the page's wording), plus raw values only where the phone must sort,
colour, or work with the clock.

- **`/api/v1/pi/market`** — `pricesAt` (ISO, for "prices as of"), and five tiers in order, each
  with its products in the page's order. Per product: type id, name, the three cell prices
  (sell, buy, split) as strings, and the panel: sell, buy, spread, 5% sell, 5% buy, units and
  orders on each side, the recipe ("Made from" lines with quantities and output per hour; for raw
  materials the planet types they come from), and "Used in" names. A missing price is a dash.
- **`/api/v1/pi/planner`** — computed with the stored settings, the stored and colony readings and
  the same functions the page uses (`selectedCharacters`, `sellerOf`, `buildTables`,
  `buildContext`, `scoreSystems`, `chosenSystems`, `planFor`):
  - a settings summary (reset days, inputs, selling, seller, characters, jumps) as label/value lines;
  - "What to make": the ranked setups, each with name, planet types, ISK a day, stock needed,
    margin, hauling, and its detail lines (buildings, inputs, outputs, taxes and fees, assumptions)
    as the page's panel words them; the skipped-for-price note;
  - "Make it all yourself": the chain rows with the same treatment;
  - "Where": the scored systems (name, security, jumps, score, planets summary), marking the chosen ones;
  - "The plan": per character the slots (planet or "factory", setup name, ISK a day, detail lines),
    totals, hauling, the merged warnings, and the "colonies make now" line;
  - the empty states the page shows (no qualified character, no map imported, no prices).
- **`/api/v1/pi/colonies`** — the characters line (planets used, missing permission, last checked),
  and per colony: character, planet, system, security, planet type, command centre level,
  what it extracts and makes, ISK a day string (with the page's dash and asterisk rules), the
  detail panel's lines, and raw times: each extractor's install and expiry, the inputs-run-out
  time, and `lastUpdate`. Also the total line. The resource is clock-dependent: built against the
  request's `now`, tagged against `ETAG_NOW` like the training resources.

### Sync and stamps

- The three resources are added to the sync list. Their stamp must cover every table their loaders
  read: PI product prices (`market_prices` rows for PI types), `pi_colonies`, `pi_colony_pins`,
  `pi_colony_checks`, `pi_planet_observations`, `pi_resource_observations`, `pi_planner_settings`,
  every character's skills, and the global tables (tags decide who is a PI character; `sde_meta`).
- `api-fixtures/v1/` gains one fixture per new route (`npm run api:fixtures`), and its README
  describes the new types.

## App changes

- `Section.PI` after Wallet (label "PI"); the pager and the strip pick it up. PI is not
  per-character: it shows all PI characters like the site.
- Three tabs using the existing segmented control: Market, Planner, Colonies. Colonies is the
  first tab shown, because "what needs a reset" is the phone's main question. *(My call.)*
- **Market:** a Sell / Buy / Split switch (remembered while the app runs), then the five tiers as
  headed lists, one row per product with its price. Tapping a row opens its breakdown and recipe
  in place (an expanding row or a sheet, whichever the app's existing screens already do).
- **Planner:** the settings summary with the line "Change these on the site", then four headed
  parts: What to make, Make it all yourself, Where, The plan. Rows expand to their detail lines.
- **Colonies:** soonest-to-expire first, each with a live countdown worked out on the phone from
  the raw expiry (the existing `time/` helpers), an expired or within-24-hours mark in the site's
  colours, what it makes and ISK a day; tap for the detail lines. With no colonies, the page's
  empty wording.
- Models are hand-written `@Serializable` classes with defaults, decoded against the fixtures by a
  test, like the existing ones. Screens read with `resource(path, serializer)` in their own body.
- Version 0.2.0, versionCode 6. `android/README.md`, `android/AGENTS.md` ("six sections" → seven)
  and the root README's app paragraph are updated.

## Constraints

- No Android-only API in `commonMain`; both the Android and desktop targets build.
- No sideways scroll inside the PI screens.
- The planner resource can be heavy to build (the plan search); it is built only when its stamp
  moves, never on every sync.
- The live server has little memory; nothing new is held in memory except the tags the sync list
  already keeps.

## Left to the builder

- Exact JSON field names and the split of files, following `resources.ts` and the existing models.
- How rows expand in Compose, following the Assets and Ships screens.
- Which detail lines are sent as label/value pairs versus plain lines.

## Delivery

Site changes deploy first (the app needs the routes). Then the release APK is built with the
existing `keystore.properties` and handed to the owner.
