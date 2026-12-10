/**
 * Detection metrics for the eval harness: what was flagged against the answer key.
 * Pure functions, so every number in the report can be recomputed by hand.
 *
 * Terms
 *   positive   an item the answer key says is fake or misleading
 *   flagged    an item whose call is Fake or Misleading
 *   abstained  an item whose call is Needs a human (counted, never as a flag)
 *   unchecked  an item in no story the agents verified (not flagged)
 */
import type { Call } from "../contracts/call";

export type Truth = "fake" | "misleading" | "real";
export type Predicted = Call | "unchecked";

export interface Scored {
  truth: Truth;
  predicted: Predicted;
  /** Calibrated probability the item's story misleads, when it was verified. */
  p: number | null;
}

export interface Rates {
  items: number;
  positives: number;
  real: number;
  flagged: number;
  truePositives: number;
  falsePositives: number;
  abstained: number;
  /** Flagged items that are fake or misleading, of all flagged. Null when nothing was flagged. */
  precision: number | null;
  /** Fake or misleading items flagged, of all fake or misleading. Null with none. */
  recall: number | null;
  /** Real items flagged, of all real items. Null with none. */
  falseAlarmRate: number | null;
  abstainRate: number;
}

const isFlag = (p: Predicted) => p === "fake" || p === "misleading";
const ratio = (a: number, b: number) => (b ? a / b : null);

export function rates(xs: Scored[]): Rates {
  const positives = xs.filter((x) => x.truth !== "real").length;
  const real = xs.length - positives;
  const flagged = xs.filter((x) => isFlag(x.predicted)).length;
  const tp = xs.filter((x) => isFlag(x.predicted) && x.truth !== "real").length;
  const fp = flagged - tp;
  const abstained = xs.filter((x) => x.predicted === "needs_human").length;
  return {
    items: xs.length,
    positives,
    real,
    flagged,
    truePositives: tp,
    falsePositives: fp,
    abstained,
    precision: ratio(tp, flagged),
    recall: ratio(tp, positives),
    falseAlarmRate: ratio(fp, real),
    abstainRate: xs.length ? abstained / xs.length : 0,
  };
}

export const CALLS: Predicted[] = ["fake", "misleading", "needs_human", "looks_real", "unchecked"];
const TRUTH_AS_CALL: Record<Truth, Call> = { fake: "fake", misleading: "misleading", real: "looks_real" };

/** Rows: the true call; columns: the predicted call (with unchecked as its own column). */
export function confusion(xs: Scored[]): Record<string, Record<string, number>> {
  const m: Record<string, Record<string, number>> = {};
  for (const t of ["fake", "misleading", "looks_real"]) m[t] = Object.fromEntries(CALLS.map((c) => [c, 0]));
  for (const x of xs) m[TRUTH_AS_CALL[x.truth]][x.predicted]++;
  return m;
}

export interface ReliabilityBin {
  from: number;
  to: number;
  n: number;
  /** Mean predicted probability in the bin. */
  meanP: number | null;
  /** Share actually fake or misleading. */
  observed: number | null;
}

/** Expected calibration error over items that were verified, with a reliability table. */
export function calibration(xs: Scored[], bins = 5): { ece: number | null; n: number; table: ReliabilityBin[] } {
  const v = xs.filter((x) => x.p !== null);
  const table: ReliabilityBin[] = Array.from({ length: bins }, (_, i) => ({ from: i / bins, to: (i + 1) / bins, n: 0, meanP: null, observed: null }));
  const sums = table.map(() => ({ p: 0, y: 0 }));
  for (const x of v) {
    const i = Math.min(bins - 1, Math.floor(x.p! * bins));
    table[i].n++;
    sums[i].p += x.p!;
    sums[i].y += x.truth !== "real" ? 1 : 0;
  }
  let ece = 0;
  table.forEach((b, i) => {
    if (!b.n) return;
    b.meanP = sums[i].p / b.n;
    b.observed = sums[i].y / b.n;
    ece += (b.n / v.length) * Math.abs(b.meanP - b.observed);
  });
  return { ece: v.length ? ece : null, n: v.length, table };
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = xs.slice().sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}
