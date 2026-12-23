import { PLANETS_SCOPE } from "../../lib/auth/sso.js";
import { listCharacters } from "../../lib/db/characters.js";
import { loadPiMarket, loadPiObservations, loadPlannerCharacters, loadPlannerSystems } from "../../lib/pages/pi.js";
import { Tabs } from "../components/Tabs.js";
import { namesLackingScope } from "./lacking-scope.js";
import { PiMarket } from "./PiMarket.js";
import { PiPlanner } from "./PiPlanner.js";
import { ScopeNotice } from "./ScopeNotice.js";

function Coming({ children }: { children: string }) {
  return <div className="yo-card"><p className="page-sub">{children}</p></div>;
}

/** Planetary Interaction. The market is the same for every character, so no active one is needed. */
export default async function PiPage() {
  const [characters, market, plannerCharacters, systems, observations] = await Promise.all([
    listCharacters(), loadPiMarket(), loadPlannerCharacters(), loadPlannerSystems(), loadPiObservations(),
  ]);

  return (
    <Tabs title="PI" label="PI views" tabs={[
      { id: "market", label: "Market", content: <><ScopeNotice names={namesLackingScope(characters, PLANETS_SCOPE)} /><PiMarket data={market} /></> },
      { id: "planner", label: "Planner", content: <PiPlanner market={market} characters={plannerCharacters} systems={systems} observations={observations} /> },
      {
        id: "colonies", label: "Colonies",
        content: <Coming>Colonies are coming next: your planets and extractor timers.</Coming>,
      },
    ]} />
  );
}
