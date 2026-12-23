import { PLANETS_SCOPE } from "../../lib/auth/sso.js";
import { listCharacters } from "../../lib/db/characters.js";
import { loadPiMarket } from "../../lib/pages/pi.js";
import { Tabs } from "../components/Tabs.js";
import { namesLackingScope } from "./lacking-scope.js";
import { PiMarket } from "./PiMarket.js";
import { ScopeNotice } from "./ScopeNotice.js";

function Coming({ children }: { children: string }) {
  return <div className="yo-card"><p className="page-sub">{children}</p></div>;
}

/** Planetary Interaction. The market is the same for every character, so no active one is needed. */
export default async function PiPage() {
  const [characters, market] = await Promise.all([listCharacters(), loadPiMarket()]);

  return (
    <Tabs title="PI" label="PI views" tabs={[
      { id: "market", label: "Market", content: <><ScopeNotice names={namesLackingScope(characters, PLANETS_SCOPE)} /><PiMarket data={market} /></> },
      {
        id: "planner", label: "Planner",
        content: <Coming>The planner is coming next: what to make on which planets for the most ISK.</Coming>,
      },
      {
        id: "colonies", label: "Colonies",
        content: <Coming>Colonies are coming after the planner: your planets and extractor timers.</Coming>,
      },
    ]} />
  );
}
