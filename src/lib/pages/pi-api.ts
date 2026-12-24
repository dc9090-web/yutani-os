import { coloniesView, type PiColoniesView } from "../pi/views/colonies.js";
import { marketView, type PiMarketView } from "../pi/views/market.js";
import { loadPiColonies, loadPiMarket } from "./pi.js";

/** What /api/v1/pi serves: the page's own loaders through the pure view builders. */

export async function loadPiMarketView(): Promise<PiMarketView> {
  return marketView(await loadPiMarket());
}

export async function loadPiColoniesView(): Promise<PiColoniesView> {
  const [colonies, market] = await Promise.all([loadPiColonies(), loadPiMarket()]);
  return coloniesView(colonies, market);
}
