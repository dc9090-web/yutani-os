# PI colony templates — design

The owner asked for "a PI template with a copy button for every item so I can copy the template and
paste it in EVE for the planets", approved the outline and asked for it built through to deploy.
Choices he did not state are marked **my call**.

## Intent

Setting up 21 planets by hand is the slowest part of PI. EVE imports a colony layout from text on
the clipboard. The planner already knows, for every setup, how many buildings of each kind fit; this
piece turns that into the text EVE reads, one click away from every setup.

## Goals

- A **Copy template** button on every row of the planner's "What to make" table and on every planet
  of the plan. It puts a template for exactly that setup on the clipboard.
- The template holds the buildings the planner counted, placed without touching, linked, with every
  route and factory recipe set.
- A short note on the page saying how to load it in EVE and what is still done by hand.

## Non-goals

- Extractor head positions and programs. Deposits differ per planet; the template sets the number of
  heads and the owner places them and starts the program.
- The command center. EVE's templates do not hold it; the owner places and upgrades it first.
- Templates for the "Make it all yourself" chain rows (several planets each). The plan's planets,
  which include those chains' planets, each have a button.
- Saving templates as files, or a library of them.

## Anti-goals

- A template the planner's own figures contradict (different building counts than the row shows).
- A template EVE refuses. This cannot be tested from here, so the page says it is unverified until
  the owner has loaded one, and the format follows real templates exactly.

## What EVE's template is

Learnt from the 78 templates on the EVE University wiki (PI Templates/List, read 24 December 2026)
and checked against the game data. JSON with these keys:

- `CmdCtrLv`: command center level, 0–5.
- `Cmt`: the template's name.
- `Diam`: a planet diameter in km, a float. The wiki's templates carry 5820.0, 8160.0 or 11860.0 and
  are offered for any planet of the type, so it is not matched against the planet.
- `Pln`: the planet type's id (11 Temperate, 12 Ice, 13 Gas, 2014 Oceanic, 2015 Lava, 2016 Barren,
  2017 Storm, 2063 Plasma).
- `P`: the buildings, in order; they are numbered from 1 by position. Each has `T` (the building's
  type id, which is specific to the planet type), `La` and `Lo` (position in radians: `La` from the
  pole, 0 to π; `Lo` around, 0 to 2π), `S` (a factory: the type id of what it makes; an extractor
  control unit: the raw resource's type id; otherwise null), `H` (an extractor control unit's heads;
  otherwise 0).
- `L`: links, each `S` and `D` (two building numbers) and `Lv` (link level, 0 in every example).
- `R`: routes, each `P` (the building numbers the goods pass through, first to last, each
  consecutive pair linked), `T` (the goods' type id) and `Q` (units per cycle: a factory input's
  recipe quantity, a factory output's recipe quantity; for an extractor a large figure).

In all 78, neighbouring buildings are 0.0120–0.0122 radians apart whatever the diameter, so spacing
is an angle, not a distance. No template has a command center building. Routes pass through at most
five buildings.

## The layout (my call throughout)

- **Grid.** A hexagonal grid with 0.0125 radians between neighbours, centred at `La` π/2, `Lo` π,
  where the grid is not distorted. Places are taken in a spiral: the centre, then ring 1 (6 places),
  ring 2 (12), ring 3 (18), and so on.
- **Order.** Hubs first (the centre is a storage facility if the fit has one, else a launchpad; then
  the other launchpads and storage), then factories from the last stage of the chain to the first,
  then extractor control units.
- **Links.** Every building but the centre links to a neighbour one ring closer to the centre, the
  first such neighbour in spiral order. Goods reach the centre by following those links.
- **Heads.** A raw resource's heads are split over its control units ten at a time, the remainder on
  the last.
- **Routes.**
  - An extractor control unit sends its raw resource to the centre. `Q` is its heads × 3000 (a
    stand-in: the real figure comes from the program the owner starts).
  - A factory takes each input from the centre when that input is extracted or made on the planet,
    and sends what it makes to the centre when another factory on the planet uses it.
  - Bought inputs and the final product are spread over all hubs by volume. Each bought-input route
    goes to the hub with the least bought input assigned so far for its capacity (launchpad
    10,000 m³, storage 12,000 m³), in m³ an hour; each final-product route likewise, counted
    separately. A factory may therefore buy from one hub and sell to another.
  - A route's path follows the links from its source to the centre and on to its destination,
    without repeating a building.
- **Link level.** The load on a link is the sum over routes through it of units per hour × m³ per
  unit (an extractor at heads × the planner's rate per head per hour × 2, for the early part of a
  program). `Lv` is the smallest level whose capacity, 1250 m³ an hour doubling per level, carries
  it. This is from memory of the game's rule, not from the game data; nearly every link stays 0.
- **Diameter.** 8160.0 for every template.
- **Name.** `Yutani · Extract Coolant · Gas · L5` or `Yutani · Factory Robotics · Barren · L5`.

A factory setup is not tied to a planet type, so the planner's settings gain "Factory planets", a
choice of the eight planet types (default Barren). A setup that needs High-Tech Production Plants
uses Barren when the choice is neither Barren nor Temperate.

## What the owner sees

- "What to make": a last column "Template" with a **Copy** button on every row. After a click it
  reads "Copied" for two seconds; if the browser refuses, "Copy failed".
- The plan: the same button on every planet that has a setup.
- Settings bar: "Factory planets" select.
- Under "What to make", one note: "Copy a template, then in EVE open the planet, Build, Open
  template, Import & Export, Load from clipboard. Place the command center first; place extractor
  heads and start programs yourself. Templates are a preview feature: turn them on in EVE under
  Settings, Feature Previews. These templates have not been loaded in the game yet."

## Left to the builder

File layout, CSS, test fixtures.
