// Short figures for the PI page. Pure, no server imports: the client bundle uses this file.

/** Values that round to less than `below` are shown as a multiple of `unit` with this many decimals. */
interface Step { below: number; unit: number; decimals: number; suffix: string }

/** Checks the limit after rounding, so 999,960 moves up to "1M" instead of reading "1000k". */
function scaled(value: number, steps: Step[]): { figure: number; step: Step } {
  for (const step of steps) {
    const figure = Number((value / step.unit).toFixed(step.decimals));
    if (figure * step.unit < step.below) return { figure, step };
  }
  throw new Error(`no step for ${value}`);
}

const PRICE_STEPS: Step[] = [
  { below: 100, unit: 1, decimals: 2, suffix: "" },
  { below: 1e3, unit: 1, decimals: 0, suffix: "" },
  { below: 1e6, unit: 1e3, decimals: 1, suffix: "k" },
  { below: 1e9, unit: 1e6, decimals: 2, suffix: "M" },
  { below: Infinity, unit: 1e9, decimals: 2, suffix: "B" },
];

/**
 * A price in the map: "3.37 ISK", "437 ISK", "11.7k ISK", "2.04M ISK". Finer than `iskShort`, because
 * raw resources cost a few ISK. No price is a dash, and a real one never reads as zero.
 */
export function piCellPrice(value: number | null): string {
  if (value === null || value <= 0) return "—";
  const { figure, step } = scaled(Math.max(value, 0.01), PRICE_STEPS);
  return `${step.below === 100 ? figure.toFixed(2) : figure}${step.suffix} ISK`;
}

const UNIT_STEPS: Step[] = [
  { below: 1e3, unit: 1, decimals: 0, suffix: "" },
  { below: 1e4, unit: 1e3, decimals: 1, suffix: "k" },
  { below: 1e6, unit: 1e3, decimals: 0, suffix: "k" },
  { below: 1e9, unit: 1e6, decimals: 1, suffix: "M" },
  { below: Infinity, unit: 1e9, decimals: 1, suffix: "B" },
];

/** A count of units on the market: "512", "1.5k", "850k", "1.2M", "3.4B". */
export function piUnits(value: number): string {
  const { figure, step } = scaled(value, UNIT_STEPS);
  return `${figure}${step.suffix}`;
}
