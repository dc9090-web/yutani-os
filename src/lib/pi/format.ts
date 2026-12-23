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

const MONEY_STEPS: Step[] = [
  { below: 1e3, unit: 1, decimals: 0, suffix: "" },
  { below: 1e6, unit: 1e3, decimals: 1, suffix: "k" },
  { below: 1e9, unit: 1e6, decimals: 2, suffix: "M" },
  { below: Infinity, unit: 1e9, decimals: 2, suffix: "B" },
];

function signed(figure: number, suffix: string): string {
  return figure === 0 ? "0" : `${figure < 0 ? "−" : ""}${Math.abs(figure)}${suffix}`;
}

/** An amount of ISK that may be a loss: "4.93M", "860k", "−1.2M". */
export function piMoney(value: number): string {
  const { figure, step } = scaled(Math.abs(value), MONEY_STEPS);
  return signed(value < 0 ? -figure : figure, step.suffix);
}

/**
 * `start` less each deduction, for a line of arithmetic the reader can check: every figure is in the
 * unit of the largest, and the figures shown add up exactly. The running balance is what gets rounded,
 * so a deduction can differ from its own rounding by one in its last digit, and the total never does.
 */
export function piMoneySum(start: number, deductions: number[]): { start: string; deductions: string[]; total: string } {
  const { step } = scaled(Math.max(start, ...deductions), MONEY_STEPS);
  const perUnit = 10 ** step.decimals;
  /** Whole counts of the last digit shown, so that subtracting them is exact. */
  const toDigits = (value: number) => Math.sign(value) * Math.round((Math.abs(value) / step.unit) * perUnit);
  const show = (digits: number) => signed(digits / perUnit, step.suffix);

  let balance = start;
  const parts = deductions.map((deduction) => {
    const before = toDigits(balance);
    balance -= deduction;
    return show(before - toDigits(balance));
  });
  return { start: show(toDigits(start)), deductions: parts, total: show(toDigits(balance)) };
}

/** A rate as a percentage with up to three decimals: 0.03375 → "3.375%". */
export function piPercent(fraction: number): string {
  return `${Number((fraction * 100).toFixed(3))}%`;
}

/** A share that may be negative, always with one decimal: "17.0%", "−50.5%". */
export function piSignedPercent(fraction: number): string {
  const figure = (Math.abs(fraction) * 100).toFixed(1);
  return `${fraction < 0 && figure !== "0.0" ? "−" : ""}${figure}%`;
}

const NUMERALS = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];

/** "Tama XIV". Planets number well past the five skill levels `roman` in view/format knows. */
export function planetLabel(system: string, index: number): string {
  return `${system} ${"X".repeat(Math.floor(index / 10))}${NUMERALS[index % 10]}`;
}
