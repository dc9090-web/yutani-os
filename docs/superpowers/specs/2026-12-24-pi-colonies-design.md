# PI colonies — design

Piece 3 of PI, after the market (`2026-12-23-pi-market-design.md`) and the planner
(`2026-12-23-pi-planner-design.md`). The owner asked for it built through to deploy without
further questions; every choice below that he did not state is marked **my call**.

## Intent

The owner runs Planetary Interaction on four characters and resets extractors every 2–3 days. The
Colonies tab answers, in this order:

1. **Which planets need me, and when?** Extractor timers, soonest first.
2. **What is each planet making, and what is that worth a day?**
3. **What do my real extractors pull?** Those figures replace the planner's assumed extraction rate.

## Goals

- A `planets` worker job stores each character's colonies from ESI.
- The Colonies tab of `/pi` lists every colony with its timer, products and an ISK-a-day estimate.
- The planner uses a colony's measured extraction rate for that planet and resource.
- The planner's plan section shows what the colonies make today, next to the plan's total.

## Non-goals

- No simulation of routes, links or storage filling up. Routes and links are not stored.
- No customs tax per colony: ESI does not give an office's tax.
- No Android screen. PI stays web-only.
- No notifications.
- No building layout view.

## Anti-goals

- A figure that looks measured but is not. Every estimate says what it leaves out.
- A zero where the answer is unknown. Unknown is a dash.
- Stock figures shown without their age.

## Constraints

- Pages never call ESI; they read Postgres. The job writes, the loader reads.
- ESI updates a colony only when its owner opens that planet in the game client. `last_update` is
  that moment. Pin contents are as of then; extractor install and expiry times are fixed at install
  and stay exact.
- None of the four characters has a colony on 24 December 2026, so the build is verified against
  fixtures shaped by `src/lib/esi/types.gen.ts`, not against live colonies.
- The model under `src/lib/pi/colonies/` is pure and client-safe, like the planner's.
- Wording and style follow the existing PI page: `pi-` CSS classes, `piMoney`, `piUnits`, sentence
  case, a dash for a missing value.

## Approaches

1. **Store the colonies, estimate with a flow model (chosen).** Keep pins without routes. A colony's
   daily output is worked out from its extractors' program averages and its factories' recipes. Simple
   to explain, and wrong only where the owner has routed things oddly.
2. **Full colony simulation** (routes, storage, each cycle), as dedicated PI tools do. Exact stock at
   any moment, but several times the work and far more ways to be subtly wrong with no live colony
   to test against.
3. **Timers only.** Cheapest, but drops the ISK figure and the planner feed, which are half the point.

## Data from ESI

- `GET /characters/{id}/planets` — one row per colony: `planet_id`, `solar_system_id`,
  `planet_type`, `upgrade_level`, `num_pins`, `last_update`.
- `GET /characters/{id}/planets/{planet_id}` — `pins`, each with `pin_id`, `type_id`, optional
  `schematic_id`, `factory_details.schematic_id`, `extractor_details` (`product_type_id`,
  `qty_per_cycle`, `cycle_time`, `heads[]`), `install_time`, `expiry_time`, `last_cycle_start`,
  `contents[]`.
- Scope `esi-planets.manage_planets.v1` (`PLANETS_SCOPE`), already granted by all four.

A pin's kind comes from its type's group in the game data: 1027 command center, 1028 factory,
1029 storage, 1030 launchpad, 1063 extractor control unit; anything else is "other".

## The job

`planets`, a character job: every 30 minutes, retry after 15. Without the scope it returns 0 and
leaves stored rows alone. One list request, then one request per colony. It replaces the
character's colonies and pins in one transaction, so a colony removed in game disappears, and
records the time of the check even when there are no colonies.

`cycle_time`: ESI's schema says seconds, CCP's own example multiplies it by 60. The game's
shortest cycle is 15 minutes, so **my call**: a value under 900 is minutes and is stored × 60.

A pin's schematic is `schematic_id`, else `factory_details.schematic_id`.

## Storage

- `pi_colonies (character_id, planet_id, solar_system_id, planet_type, upgrade_level, last_update)`,
  key `(character_id, planet_id)`, cascades from `characters`.
- `pi_colony_pins (character_id, planet_id, pin_id, type_id, schematic_id, product_type_id,
  qty_per_cycle, cycle_seconds, heads, install_time, expiry_time, last_cycle_start, contents jsonb)`,
  key `(character_id, planet_id, pin_id)`, cascades from `pi_colonies`.
- `pi_colony_checks (character_id, checked_at)`: when the job last read this character's colonies.

## The model

**Extractor program.** CCP's published calculation (developers.eveonline.com/docs/guides/pi, read
24 December 2026), with decay 0.012 and noise 0.8:

```
cycles   = floor(programSeconds / cycleSeconds)
barWidth = cycleSeconds / 900
for i in 0 .. cycles-1:
  t        = (i + 0.5) * barWidth
  decay    = qtyPerCycle / (1 + t * 0.012)
  phase    = qtyPerCycle ^ 0.7
  wave     = max((cos(phase + t/12) + cos(phase/2 + t*0.2) + cos(t*0.5)) / 3, 0)
  output_i = floor(barWidth * decay * (1 + 0.8 * wave))
```

Reference values: `qtyPerCycle` 6965, cycle 1800 s, program 171000 s gives 95 cycles starting
24261, 20481, 16053, 13903, ending 5113, 5389, total 789314. `qtyPerCycle` 1200, cycle 7200 s,
program 259200 s gives 36 cycles starting 9160, 12717, 10090, total 170973 (2374.625 an hour).

An extractor is **running** at a moment when `install ≤ moment < expiry`. An extractor pin with no
product, no install or no expiry has **no program**.

**Flow, per colony, in units a day.**

- A raw resource's supply is the sum over running extractors of program total ÷ program hours × 24.
- A type is **made here** when any extractor on the planet is programmed for it (running or not) or
  any factory here makes it.
- Factories are grouped by what they make and taken lowest tier first, then by type id. A group's
  full rate is `count × 86400 / cycleSeconds` runs a day. Each input that is made here limits the
  group to what is left of that input; inputs not made here are **imports** and do not limit it.
  **My call:** an imported input is assumed supplied.
- Exports are every type with more extracted or made than consumed.
- An import's stock is the sum of that type over all the colony's pin contents. It **runs out** at
  `last_update + stock ÷ use a day`. No stock means it ran out at `last_update`.
- A factory whose schematic is not in the game data is left out of the flow and shown as an unknown
  recipe.

**Attention.** A colony needs the owner at the earliest of: each programmed extractor's expiry, and
each import's run-out. An extractor with no program needs him now. A colony with no extractor and
no factory is idle and sorts last. States: `expired` (the moment has passed), `soon` (within 24
hours), `ok`, `idle`.

**Value.** Exports at the Jita buy price minus imports at the Jita sell price, a day. It is before
customs tax and market fees and the page says so. A type with no price counts as nothing and is
named as unpriced.

**Readings for the planner.** Each programmed extractor with at least one head and at least one
cycle gives a reading for its planet and resource: units an hour = program total ÷ program hours,
its heads, its program hours (clamped to 1–336). Several extractors of one character on one
resource are summed (units and heads). When two characters have one, the later install wins.
Expired programs count: they are the last real measurement. **My call:** a colony reading replaces
a typed reading for the same planet and resource, because it is what the game actually paid out.

## What the owner sees

**Colonies tab**

- The existing notice for characters that have not granted the scope.
- Three figures: colonies used of colonies allowed; the next colony needing him (character, planet,
  when); the estimated ISK a day with "before customs tax and fees".
- One line per character: colonies used of allowed, and when the app last checked with EVE.
- A table of colonies, the one needing him soonest first, idle last: character, planet with its
  security, planet type, command center level, extracting, making, needs you, ISK a day, seen in
  game. "Needs you" reads "Extractor ended 3 h ago", "Extractor ends in 1 d 4 h", "Inputs run out
  in 6 h", "Extractor has no program", "Nothing running", and is coloured by state.
- Clicking a colony opens the panel the other tabs use: each extractor (resource, heads, average an
  hour, program total, share extracted so far, end time), each factory group (count, product, share
  of full rate), imports a day with stock and run-out, exports a day with value, and the stock as of
  "seen in game".
- A standing note: EVE only updates a colony when you open that planet in game, so stock is as of
  "Seen in game"; extractor timers stay exact.
- With no colonies: a card saying none are set up yet and that a new one appears within about half
  an hour, plus the per-character lines.
- Times tick on the page each minute without a reload.

**Planner tab**

- In Where, a resource with a colony reading shows the rate and "from <character>'s colony" in
  place of its three entry fields.
- In the plan section, when there are colonies: "Your colonies now make about X a day, before
  customs tax and fees."

## Left to the builder

File layout inside the named modules, CSS details, test fixtures, and the exact panel markup.
