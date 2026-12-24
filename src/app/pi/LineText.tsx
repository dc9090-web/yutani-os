import { Fragment } from "react";
import type { Line } from "../../lib/pi/line.js";

export function LineText({ line }: { line: Line }) {
  return line.map((part, i) => (
    <Fragment key={i}>{typeof part === "string" ? part : <span className="yo-mono">{part.mono}</span>}</Fragment>
  ));
}
