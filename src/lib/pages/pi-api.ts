import { getPlannerSettings } from "../db/pi-settings.js";
import { DEFAULT_SETTINGS } from "../pi/planner/settings.js";
import { coloniesView, type PiColoniesView } from "../pi/views/colonies.js";
import { marketView, type PiMarketView } from "../pi/views/market.js";
import { plannerView, type PiPlannerView } from "../pi/views/planner.js";
import { loadPiColonies, loadPiMarket, loadPiObservations, loadPlannerCharacters, loadPlannerSystems } from "./pi.js";

/** What /api/v1/pi serves: the page's own loaders through the pure view builders. */

export async function loadPiMarketView(): Promise<PiMarketView> {
  return marketView(await loadPiMarket());
}

export async function loadPiColoniesView(): Promise<PiColoniesView> {
  const [colonies, market] = await Promise.all([loadPiColonies(), loadPiMarket()]);
  return coloniesView(colonies, market);
}

export async function loadPiPlannerView(): Promise<PiPlannerView> {
  // The planner's readings include the colonies' own.
  const { colonies } = await loadPiColonies();
  const [market, characters, systems, observations, settings] = await Promise.all([
    loadPiMarket(), loadPlannerCharacters(), loadPlannerSystems(), loadPiObservations(colonies), getPlannerSettings(),
  ]);
  return plannerView({ market, characters, systems, observations, colonies, settings: settings ?? DEFAULT_SETTINGS });
}
