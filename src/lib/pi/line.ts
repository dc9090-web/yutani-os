/** One line of text; the `mono` parts are figures, set in the mono face on the page. */
export type Line = (string | { mono: string })[];

export function lineText(line: Line): string {
  return line.map((part) => (typeof part === "string" ? part : part.mono)).join("");
}
