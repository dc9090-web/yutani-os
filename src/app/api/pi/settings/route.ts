import { NextResponse, type NextRequest } from "next/server";
import { clearPlannerSettings, savePlannerSettings } from "../../../../lib/db/pi-settings.js";
import { DEFAULT_SETTINGS, parseSettings } from "../../../../lib/pi/planner/settings.js";

/** Stores the planner's settings; JSON `null` goes back to the defaults. */
export async function PUT(req: NextRequest) {
  // Broken JSON reads as undefined, which must not pass for the null that clears.
  const body: unknown = await req.json().catch(() => undefined);
  if (body === null) {
    await clearPlannerSettings();
    return NextResponse.json(DEFAULT_SETTINGS);
  }
  if (typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "invalid settings" }, { status: 400 });
  const settings = parseSettings(body);
  await savePlannerSettings(settings);
  return NextResponse.json(settings);
}
