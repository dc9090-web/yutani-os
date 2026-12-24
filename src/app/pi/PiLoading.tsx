import { PI_LOADING } from "../../lib/pi/market-words.js";

/** Shown in place of the market and the planner until the game data is imported. */
export function PiLoading() {
  return (
    <div className="yo-card">
      <p className="page-sub">{PI_LOADING}</p>
    </div>
  );
}
