import { NextResponse, type NextRequest } from "next/server";
import { getObservations, observationTargetExists, writeObservation } from "../../../../lib/db/pi-observations.js";
import { parseObservationWrite } from "../../../../lib/pi/planner/observations.js";
export async function PUT(req: NextRequest) {
  const write = parseObservationWrite(await req.json().catch(() => null));
  if (!write) return NextResponse.json({ error: "invalid observation" }, { status: 400 });
  if (!(await observationTargetExists(write))) return NextResponse.json({ error: "unknown planet or resource" }, { status: 404 });
  await writeObservation(write);
  return NextResponse.json(await getObservations());
}
