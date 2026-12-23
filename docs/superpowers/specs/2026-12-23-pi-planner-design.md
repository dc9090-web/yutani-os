# PI planner — design

Date: 23 December 2026. Second of three PI pieces. The first, PI market
(`2026-12-23-pi-market-design.md`), is live and supplies products, recipes, planets, stargates and
Jita prices.

## Intent

The owner has four characters — Faster Than-Light (6 planets), Faster Than-Ever, Reacher-9 and
Lana C (5 each) — 21 planets, all with Command Center Upgrades 5. They want the most ISK from PI
with a reset every 2–3 days: extraction in low-sec within a few jumps of Jita, factory planets in
high-sec, everything sold in Jita.

The Planner tab on `/pi` answers three questions, in this order:

1. **What should a planet make?** Every sensible way to set up one planet, ranked by ISK per day
   after taxes and fees.
2. **Where?** Low-sec systems near Jita, ranked by what a character's planets could earn there.
3. **What is the plan?** Which setup each of the 21 planets should run, per character, with the
   total.

The owner asked for the designer's judgement on the open choices. Everything under "Design" is the
designer's call unless marked as the owner's.

**Owner's decisions:** low-sec extraction near Jita and high-sec factories; a 2–3 day reset; factory
planets may buy their inputs in Jita by default, with the self-supplied alternative shown beside it.

## Honest limits

These shape the design and must be visible on the page, not buried:

- **How much an extractor yields on a given planet is not published.** It is visible only in the
  game client. The planner uses an assumed rate, shown as an assumption next to every figure that
  depends on it, and lets the owner replace it with what they see in-game, per planet.
- **A customs office's tax rate is not published either.** Same treatment: an assumed rate, replaced
  per planet by what the owner reads in-game.
- **Prices are region-wide aggregates** for The Forge, refreshed hourly. The planner uses the 5%
  prices (Fuzzwork's `percentile`), not the single best order, so one stray order does not move a
  ranking.
- **Market depth is a snapshot** of the order book, not sales history. The planner can warn that a
  plan is large against what is on the market now; it cannot say how fast goods sell.

The owner's two existing colonies (read from ESI on 23 December 2026) are both in high-sec (Jatate
0.64 and Uedama 0.51) and their extractor programs had expired, so they give no low-sec figure.
Measured there: 260 units per head per hour on a 14-day program, and 3,514 per head per hour in the
first hour of a 1-hour program.

## Goals

- A Planner tab that ranks planet setups by ISK per day for the owner's skills and settings.
- A "make it all yourself" comparison: what the same products earn per planet when the factories
  are fed only by the owner's extraction planets.
- A shortlist of low-sec systems near Jita with their planet types and a score.
- Places to enter what the owner sees in-game for a planet (extraction rate, tax), kept between
  visits, and used in place of the assumptions.
- A plan for the 21 planets, per character, with a total and with warnings where it leans on thin
  markets.
- Every figure traceable: clicking a setup shows the buildings, the inputs and outputs per day, each
  tax and fee, and the hauling volume.

## Non-goals

- Reading or tracking live colonies and extractor timers (piece 3).
- Placing buildings on a planet's surface, link routing, or head positions.
- Null-sec, wormholes, or selling anywhere but Jita.
- Price history, forecasts, or an optimiser that proves a plan is the mathematical best. The plan is
  a clearly explained greedy choice.
- The Android app.

## Anti-goals

- A confident ranking that hides its assumptions. A setup whose profit rests on the assumed
  extraction rate or an assumed tax must say so in the row.
- A plan that tells the owner to put 21 planets into one product whose market cannot absorb it,
  without a warning.
- Numbers the owner cannot reproduce by hand from the breakdown.

## Game rules the maths uses

From the EVE University wiki (Planetary Industry, Planetary Commodities, Planetary buildings, Colony
management, Setting up a planetary colony; read 23 December 2026) and the app's own game data. The
wiki's building pages are 2022 revisions; where the game data holds the figure it wins.

**Command centre, level 5:** 19,000 MW power, 25,415 tf CPU. (Levels 0–4: 6,000/1,675;
9,000/7,057; 12,000/12,136; 15,000/17,215; 17,000/21,315.) Not in the game data; a constant table.

**Buildings** (power MW / CPU tf, from the game data's `powerLoad` / `cpuLoad`; build cost from the
wiki):

| Building | Power | CPU | Cost (ISK) | Notes |
|---|---|---|---|---|
| Extractor Control Unit | 2,600 | 400 | 45,000 | up to 10 heads |
| Extractor head | 550 | 110 | 0 | |
| Basic Industry Facility | 800 | 200 | 75,000 | raw → processed |
| Advanced Industry Facility | 700 | 500 | 250,000 | processed → refined → specialized |
| High-Tech Production Plant | 400 | 1,100 | 525,000 | → advanced; Barren and Temperate planets only |
| Storage Facility | 700 | 500 | 250,000 | 12,000 m³ |
| Launchpad | 700 | 3,600 | 900,000 | 10,000 m³ |

Head figures are in the game data too, on the extractor unit (`ecuExtractorHeadPower`,
`ecuExtractorHeadCPU`).

**Links** cost power and CPU by length, which depends on layout. The planner does not lay planets
out, so it reserves a flat allowance: 500 MW + 15 MW per building, and 400 tf + 20 tf per building.
This is an assumption and is listed with the others.

**Recipes** come from the game data: raw → processed is 3,000 → 20 per 30 minutes; processed →
refined 40 + 40 → 5 per hour; refined → specialized 10 each of two or three inputs → 3 per hour;
→ advanced 6 each of three specialized (or two specialized and 40 processed) → 1 per hour. Volumes
per unit come from the game data.

**Customs tax.** Tax base per unit: raw 5, processed 400, refined 7,200, specialized 60,000,
advanced 1,200,000 ISK. Export fee = base × rate. Import fee = base × rate × 0.5.

- High-sec, player-owned office: rate = 10% − 1% per level of Customs Code Expertise + the owner's
  rate.
- Low-sec, player-owned office: rate = the owner's rate.
- Low-sec, NPC office: 17%.

Every planet has a launchpad; launching from the command centre (1.5× the fee) is not modelled.

**Extraction.** One Basic Industry Facility consumes 6,000 raw per hour. The planner models an
extractor as *heads × rate*, where rate is raw units per head per hour averaged over the whole
program. A planet may run several extractor units on the same resource. Head overlap is not
modelled.

Output decays through a program, so the average depends on its length. The planner defines every
rate **at a 3-day program** and scales it to another length L by `f(L) / f(3 days)`, where
`f(L) = ln(1 + 0.012 n) / (0.012 n)` and `n` is L in 15-minute units. (The decay constant 0.012 per
15 minutes is the figure community tools use; the builder cites a source. It gives a 14-day average
about 41% of the 3-day one and a 1-day average about 54% higher.) The program length is the reset
setting. This scaling is an approximation and is listed with the assumptions.

**Market fees.** Sales tax and broker fee depend on the selling character's Accounting and Broker
Relations. The builder must confirm the current formulas from a dated source and cite it in the
code; the figures the designer believes are sales tax 7.5% × (1 − 0.11 × Accounting) and broker fee
3% − 0.3% × Broker Relations at an NPC station, ignoring standings.

## Settings

Shown at the top of the Planner tab, remembered in the browser, each with its default:

| Setting | Default | Notes |
|---|---|---|
| Reset every | 3 days | 1–14 |
| Selling | Instant | *Instant*: buy inputs at the 5% sell price, sell outputs at the 5% buy price, pay sales tax. *Orders*: buy inputs with buy orders at the 5% buy price plus broker fee; sell with sell orders at the 5% sell price less broker fee and sales tax. |
| Seller | the character with the lowest fees | sets the fee rates |
| Factory inputs | Bought in Jita | or *Own extraction only*; changes the plan only, both tables always show |
| Extraction rate, low-sec | 1,500 per head per hour | **assumed**; for a 3-day program, scaled to the reset |
| Low-sec customs tax | 10% | **assumed** |
| High-sec customs owner tax | 10% | **assumed**; the NPC part is added per character from their skill |
| Search within | 6 jumps of Jita | 1–12 |
| Market share cap | 5% | per product, per reset, of the units on the book; see "The plan" |

The command-centre level and each character's planet count come from their skills.

## Design

### 1. Setups

A *setup* is one way to run one planet. Setups are computed from the recipes, not listed by hand.

- **Extraction setups** exist per planet type and per product the planet type can make alone: every
  processed product whose raw resource the planet type yields, and every refined product both of
  whose processed inputs come from raws that planet type yields. The planet extracts, processes
  (and refines) on site, and exports the product.
- **Factory setups** exist per product of tier refined, specialized or advanced, in two depths:
  inputs one tier down (processed → refined, refined → specialized, specialized → advanced), and
  for specialized products also two tiers down (processed → refined → specialized on one planet).
  Advanced products need a Barren or Temperate planet. The planet imports the inputs, runs for one
  reset period, and exports the product.

For each setup the **fit** picks the building counts that maximise output within the command
centre's power and CPU after the link allowance:

- Extraction: for each raw resource a number of heads, spread over as many extractor units as they
  need (10 heads per unit), Basic and Advanced facilities, at least one launchpad, plus storage
  where it pays; one reset's output must fit in them. Output is limited by both what the
  heads deliver at the given rate and what the facilities can process.
- Factory: numbers of facilities at each stage of the recipe chain, plus launchpads and storage
  facilities (at least one launchpad). The inputs for one whole reset period must fit in the
  planet's storage; the fit trades storage against facilities and picks the best output per day.
- **Facilities may run part-time.** Output is the smallest stage capacity along the chain, not a
  whole-number recipe ratio: five specialized facilities fed by eighteen refined ones is a valid
  fit if it yields more than four and sixteen. Unused input is not bought.
- Ties in output go to the cheaper setup.

A setup's result:

- buildings and one-off setup cost (command centre 81,000 ISK plus upgrades to level 5 —
  580,000 + 930,000 + 1,200,000 + 1,500,000 + 2,100,000 — plus buildings);
- inputs and outputs per day, in units and m³;
- per day: revenue, input cost, import tax, export tax, market fees, and **profit**;
- **hauling per reset** in m³, in and out;
- which assumptions it rests on (extraction rate; which tax rate).

Per character the only difference is the high-sec tax (Customs Code Expertise) — so factory setups
are evaluated per character where it matters and otherwise shown for the seller's skills.

### 2. "Make it all yourself"

For each refined, specialized and advanced product: the chain when nothing is bought. It is defined
recursively. The **planets needed per unit per day** of a product is the smaller of:

- an extraction setup that makes it directly (the best planet type, at the low-sec rate): one planet
  divided by its daily output; and
- the one-tier-down factory setup for it: one planet divided by its daily output, plus, for each
  input, the units needed per unit of product times that input's own planets needed.

So an advanced product's chain includes the specialized factory planets under it, and a refined
input may come from a planet that extracts and refines on site. Planet counts in this table are
fractional (shown to one decimal): it answers "what does this product earn per planet when I make
everything", and reports planets needed for one final factory planet, total profit per day, and
**profit per planet per day** — the figure comparable with the setups table. Goods moved between the
owner's planets pay export tax leaving one planet and import tax entering the next, and are never
sold or bought; only the final product meets the market. The table ignores which planet types a
particular system has.

### 3. Systems

Low-sec systems (by the app's existing security-class helper, `secClass` in `src/lib/view/format.ts`,
which handles the rounding rule) within the search distance of Jita by stargate. For each: name, security, jumps from Jita, how many of those jumps are in low-sec,
planets by type, and a **score**: the best total profit per day one character with five planets
could make there from extraction setups, using each planet's observed figures where the owner has
entered them and the assumptions otherwise. A character can hold one colony per planet.

The owner may choose more than one system; they are used in the order chosen. Until the owner
chooses, the top-scored system is the only one.

Selecting a system lists its planets. Each planet shows its type, the best extraction setup for it
and its profit per day, and takes the owner's observations:

- **customs tax** for the planet (percent, and whether the office is NPC-owned);
- per raw resource the planet type yields: **units per hour** the in-game extractor window shows,
  with the **number of heads** and **program length** it was read at. The planner turns that into a
  rate per head at a 3-day program using the same scaling as the assumed rate.

Observations are stored in the database (they are the owner's field notes and should survive a
browser change), one row per planet and per planet-resource. Clearing a field removes the
observation.

### 4. The plan

For the chosen systems and the current settings, the plan assigns a setup to each of the 21 planet
slots (each character has as many slots as their skill allows).

**One of the owner's colonies per planet.** Deposits on a planet are shared, so the plan never puts
two of the owner's characters on the same low-sec planet. Extraction slots are therefore limited to
the planets of the chosen systems; when they run out, the plan says so and suggests adding a system.

**The market share cap.** Goods are sold once per reset, and the 5% price describes only the best
5% of the book, so the cap is per reset: across the whole plan, the units of a product sold in one
reset may not exceed the cap share (default 5%) of the units on the book, and likewise the units of
an input bought in one reset. Which side of the book counts:

| | Selling an output | Buying an input |
|---|---|---|
| Instant | units wanted (buy side) | units for sale (sell side) |
| Orders | units for sale (sell side: the listings competed with) | units wanted (buy side) |

**Inputs bought (the default):**

1. Candidates are every (character, setup) pair: each factory setup for each character at that
   character's high-sec tax, and each extraction setup on each planet of the chosen systems.
2. Repeatedly take the candidate with the highest profit per day among those that still fit: the
   character has a free slot; the planet (for extraction) has no colony of the owner's yet; and
   adding it keeps every product within the share cap. Extraction ties go to the character with the
   highest high-sec tax, so the low-tax characters keep slots for factories.
3. Stop when no slot is free or no remaining candidate makes a profit. A slot is left empty rather
   than given a losing setup, and the plan says how many are empty and why.

The plan does not move goods between the owner's own planets in this mode. If it both sells and
buys the same product, it says so in a note.

**Own extraction only:** the plan is built from chains. For each refined, specialized or advanced
product whose chain can be made from the planet types of the chosen systems, take whole-number
planets: one final factory planet, and each stage below it rounded up to whole planets (surplus from
rounding is sold at the market). Repeatedly add the chain with the highest profit per planet that
still fits the free slots, the free planets and the share cap; then give any slots left the best
extraction setup that fits, or leave them empty as above.

The plan shows, per character, each planet's setup, where it is (the chosen low-sec system and
planet, or "any high-sec planet"), profit per day and hauling per reset; then totals: profit per
day, per month, one-off setup cost, total hauling per reset, and working capital (the cost of one
reset's inputs). Warnings appear where a product hit the share cap, where a setup rests on an
assumed rate or tax, and where a price is missing (such setups are left out, never treated as
zero).

### 5. The page

The Planner tab replaces its "coming" card. Top to bottom: settings; the setups table; the "make it
all yourself" table; systems; the plan. Each table is sortable by its numeric columns and shows the
top rows with a "show all" control, except the plan's per-character tables: they show every slot, in
slot order, and are not sortable.

```
PI                                            [ Market | Planner | Colonies ]
Reset 3 days · Instant · Seller Faster Than-Light · Inputs bought · Low-sec rate 1,500 (assumed) …

WHAT TO MAKE                                                    profit/day   haul/reset
Factory  Robotics            processed → specialized  any        6.3M        8,700 m³ in
Extract  Coolant             Gas, Storm               low-sec    4.1M *        360 m³ out
…                                                    * rests on the assumed extraction rate

┌ Factory: Robotics (processed → specialized) ────────────────────────────────┐
│ 20 Advanced facilities (16 + 4), 2 launchpads, 1 storage · setup 13.9M      │
│ In/day: Mechanical Parts' and Consumer Electronics' inputs …  Out/day: 288  │
│ Revenue 24.2M − inputs 16.1M − import tax 0.9M − export tax 0.6M − fees 0.3M│
└─────────────────────────────────────────────────────────────────────────────┘

MAKE IT ALL YOURSELF        planets    profit/day   per planet
WHERE (low-sec, ≤ 6 jumps)  jumps  low-sec jumps  planets            score
THE PLAN                    Faster Than-Light: 4 × …   total 96M/day
```

(Figures in the sketch are illustrative.) The detail panel follows piece 1's pattern: it docks to
the bottom of the window on wide screens.

Structure: the profit model — fit, taxes, fees, setups, chains, system score, plan — is pure
functions under `src/lib/pi/`, tested without a browser or database, and run in the browser so
changing a setting re-ranks at once. The server loads one data object (products and prices from
piece 1's loader, building costs, characters' relevant skills, the systems within 12 jumps with
their planets and route figures, and the stored observations). Saving an observation is one small
authenticated endpoint.

### 6. Building it in two stages

Each stage is deployed on its own.

- **Stage A — what to make:** the model, settings, the setups table with its breakdown panel, and
  "make it all yourself".
- **Stage B — where, and the plan:** systems, observations, and the plan.

## Testing

- The fit: hand-checked cases (for example a level-5 factory planet for a two-input refined product
  with a 3-day reset; an extraction planet at 1,500 and at 6,000 per head per hour) with building
  counts that provably stay within power and CPU, and a property test that no fit exceeds the
  budget.
- The program-length scaling: 3 days gives factor 1; 14 days about 0.41; 1 day about 1.54.
- Part-time facilities: a two-input specialized product where five-and-eighteen beats four-and-sixteen.
- Taxes and fees: the wiki's worked examples (400 ISK processed unit exported at 10% = 40 ISK); each
  character's high-sec rate from their skill.
- Profit: one setup computed by hand end to end in the test, both selling modes.
- Chains: planets needed and profit per planet for one refined and one specialized product.
- Systems: distance, low-sec jumps and the low-sec filter on a small hand-built map; the score with
  and without observations.
- The plan: the share cap (per reset, right side of the book in each selling mode) diverts planets
  to the next product; never two of the owner's colonies on one planet; a slot stays empty when
  nothing profits; a product with a missing price is left out; extraction ties go to the
  highest-tax character; own-extraction mode fills whole chains and sells rounding surplus.
- The page: settings persistence with bad stored values, sorting, the breakdown panel's arithmetic
  matching the row, the assumption markers, saving and clearing an observation.

## Left to the builder

- File and function names, table names, SQL, and the endpoint's shape.
- The exact enumeration strategy in the fit, provided it is exhaustive over the stated choices.
- Layout details within the design system and piece 1's patterns.
- Confirming the market-fee formulas and the extraction decay constant against a dated source.

## Open after this piece

- Whether to price from Jita 4-4 only rather than the whole region.
- Replacing the assumed extraction rate with figures read from the owner's live colonies (piece 3).
