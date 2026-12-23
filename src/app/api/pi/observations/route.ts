import { NextResponse, type NextRequest } from "next/server";
import { getObservations, observationTargetExists, writeObservation } from "../../../../lib/db/pi-observations.js";
import { parseObservationWrite } from "../../../../lib/pi/planner/observations.js";
export async function PUT(req: NextRequest) {
  const write = parseObservationWrite(await req.json().catch(() => null));
  if (!write) return NextResponse.json({ error: "invalid observation" }, { status: 400 });
  // A clear is not checked: a row must stay removable after a game-data update drops its planet or yield.
  if (write.value !== null && !(await observationTargetExists(write))) return NextResponse.json({ error: "unknown planet or resource" }, { status: 404 });
  await writeObservation(write);
  return NextResponse.json(await getObservations());
}
