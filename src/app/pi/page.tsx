import { PLANETS_SCOPE } from "../../lib/auth/sso.js";
import { listCharacters } from "../../lib/db/characters.js";
import { getPlannerSettings } from "../../lib/db/pi-settings.js";
import { loadPiColonies, loadPiMarket, loadPiObservations, loadPlannerCharacters, loadPlannerSystems } from "../../lib/pages/pi.js";
import { coloniesPerDay } from "../../lib/pi/colonies/total.js";
import { Tabs } from "../components/Tabs.js";
import { namesLackingScope } from "./lacking-scope.js";
import { PiColonies } from "./PiColonies.js";
import { PiMarket } from "./PiMarket.js";
import { PiPlanner } from "./PiPlanner.js";
import { ScopeNotice } from "./ScopeNotice.js";

/** Planetary Interaction. The market is the same for every character, so no active one is needed. */
export default async function PiPage() {
  // The planner's readings include the colonies' own.
  const colonies = await loadPiColonies();
  const [characters, market, plannerCharacters, systems, observations, savedSettings] = await Promise.all([
    listCharacters(), loadPiMarket(), loadPlannerCharacters(), loadPlannerSystems(), loadPiObservations(colonies.colonies),
    getPlannerSettings(),
  ]);
  const now = Date.now();

  return (
    <Tabs title="PI" label="PI views" tabs={[
      { id: "market", label: "Market", content: <><ScopeNotice names={namesLackingScope(characters, PLANETS_SCOPE)} /><PiMarket data={market} /></> },
      {
        id: "planner", label: "Planner",
        content: (
          <PiPlanner
            market={market} characters={plannerCharacters} systems={systems} observations={observations}
            coloniesPerDay={coloniesPerDay(colonies.colonies, market.products, now)}
            savedSettings={savedSettings} loadedAt={now}
          />
        ),
      },
      {
        id: "colonies", label: "Colonies",
        content: <PiColonies data={colonies} market={market} now={now} />,
      },
    ]} />
  );
}
