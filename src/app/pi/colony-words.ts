// How the Colonies tab words its times. Pure: the table and the panel share it.
import type { Attention } from "../../lib/pi/colonies/status.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "3 h", "1 d 4 h", "12 m"; never negative. */
export function spanText(ms: number): string {
  if (ms < HOUR) return `${Math.max(0, Math.floor(ms / MINUTE))} m`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} h`;
  const hours = Math.floor((ms % DAY) / HOUR);
  return `${Math.floor(ms / DAY)} d${hours === 0 ? "" : ` ${hours} h`}`;
}

/** "ran out 2 h ago" | "run out in 6 h", with the verb forms given. */
export function whenText(past: string, future: string, atMs: number, nowMs: number): string {
  return atMs <= nowMs ? `${past} ${spanText(nowMs - atMs)} ago` : `${future} in ${spanText(atMs - nowMs)}`;
}

/** What the colony needs, and when. `unknownRecipe`: it has factories the game data has no recipe for, so
 *  an idle one is not known to be idle. */
export function attentionText({ reason, atMs }: Attention, nowMs: number, unknownRecipe = false): string {
  switch (reason) {
    case "noProgram": return "Extractor has no program";
    case "extractor": return `Extractor ${whenText("ended", "ends", atMs!, nowMs)}`;
    case "inputs": return `Inputs ${whenText("ran out", "run out", atMs!, nowMs)}`;
    case "idle": return unknownRecipe ? "Recipe not known" : "Nothing running";
  }
}
