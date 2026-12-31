/**
 * The judge: turns evidence records into one verdict. Hosted models never take
 * part. Not-checked evidence carries zero weight by contract. The weights are
 * trained and calibrated on simulated mornings (data/judge-calibration.json).
 */
import type { Evidence, Verdict, VerdictLabel } from "../contracts";
import { explain } from "./explain";
// Trained by scripts/train-judge.ts; weights.placeholder.json keeps the earlier hand-set weights for comparison.
import W from "./weights.json";

export const JUDGE = W;

/** A set of judge weights: the seed's (weights.json) or one trained on a feed (weights.feed.json). */
export interface JudgeWeights {
  placeholder: boolean;
  version: string;
  bias: number;
  weights: Record<string, number>;
  abstainBand: number[];
  mechanismFloor: number;
  /**
   * editVoidsReputation: a reputable first poster vouches for the original, not for a later edit of
   * it, so a detected edit (crop or overlay, changed words, changed date) cancels that credit.
   */
  rules?: { editVoidsReputation?: boolean };
}

/** Features as a given set of weights reads them (rules applied). */
export function featuresFor(f: JudgeFeatures, J: JudgeWeights = W): JudgeFeatures {
  if (J.rules?.editVoidsReputation && Math.max(f.image_edit, f.image_text_changed, f.date_changed, f.facts_changed) > 0) return { ...f, reputation_good: 0 };
  return f;
}

export interface JudgeFeatures {
  coordination: number;
  archive_match: number;
  fact_check_false: number;
  fact_check_true: number;
  date_changed: number;
  image_edit: number;
  error_level: number;
  reputation_good: number;
  new_accounts: number;
  ai_image: number;
  /** An official account denies the claim (or the words in its image or speech). */
  contradiction_false: number;
  /** An official account says the same thing. */
  contradiction_true: number;
  /** The same image appeared earlier with different words. */
  image_text_changed: number;
  /** Content credentials say a generator made it. */
  c2pa_ai: number;
  /** A retelling changed a number, time, date, place or outcome of the report it came from. */
  facts_changed: number;
  /** It is built like a common scam or false cure. */
  known_scam: number;
}

const ok = (e: Evidence) => e.status === "ok";
const strengthOf = (ev: Evidence[], signal: string, dir: Evidence["direction"]) =>
  Math.max(0, ...ev.filter((e) => ok(e) && e.signal === signal && e.direction === dir).map((e) => e.strength));

export function features(ev: Evidence[]): JudgeFeatures {
  return {
    coordination: strengthOf(ev, "coordination_score", "supports_false"),
    archive_match: strengthOf(ev, "archive_match", "supports_false"),
    // A live fact-check from a real fact-checker counts the same as one from the desk.
    fact_check_false: Math.max(strengthOf(ev, "fact_check_match", "supports_false"), strengthOf(ev, "live_fact_check", "supports_false")),
    fact_check_true: Math.max(strengthOf(ev, "fact_check_match", "supports_true"), strengthOf(ev, "live_fact_check", "supports_true")),
    date_changed: strengthOf(ev, "date_changed", "supports_false"),
    image_edit: strengthOf(ev, "image_edit_lineage", "supports_false"),
    error_level: strengthOf(ev, "error_level", "supports_false"),
    reputation_good: strengthOf(ev, "patient_zero", "supports_true"),
    new_accounts: strengthOf(ev, "new_accounts", "supports_false"),
    ai_image: strengthOf(ev, "ai_image_detector", "supports_false"),
    contradiction_false: strengthOf(ev, "contradiction", "supports_false"),
    contradiction_true: strengthOf(ev, "contradiction", "supports_true"),
    image_text_changed: strengthOf(ev, "image_text_changed", "supports_false"),
    c2pa_ai: strengthOf(ev, "c2pa", "supports_false"),
    facts_changed: strengthOf(ev, "facts_changed", "supports_false"),
    known_scam: strengthOf(ev, "known_scam", "supports_false"),
  };
}

/** Probability that the story is misleading, from the weighted evidence. */
export function misleadingProbability(f: JudgeFeatures, J: JudgeWeights = W): number {
  const w = J.weights;
  let z = J.bias;
  for (const [k, v] of Object.entries(featuresFor(f, J))) z += (w[k] ?? 0) * v;
  return 1 / (1 + Math.exp(-z));
}

/** How misleading it is: the mechanism with the strongest evidence. */
export function mechanism(f: JudgeFeatures, floor: number = W.mechanismFloor): VerdictLabel | null {
  const options: [VerdictLabel, number][] = [
    ["coordinated_campaign", f.coordination],
    ["missing_context", Math.max(f.archive_match, f.date_changed)],
    ["manipulated_media", Math.max(f.image_edit, f.image_text_changed)],
    ["synthetic_media", Math.max(f.ai_image, f.c2pa_ai)],
  ];
  options.sort((a, b) => b[1] - a[1]);
  if (options[0][1] >= floor) return options[0][0];
  // Only when nothing says how it misleads: a published fact-check that rates the claim false.
  return Math.max(f.fact_check_false, f.contradiction_false, f.facts_changed, f.known_scam) >= floor ? "false_claim" : null;
}

export function judge(ev: Evidence[], J: JudgeWeights = W): Verdict {
  const f = features(ev);
  const p = misleadingProbability(f, J);
  const [lo, hi] = J.abstainBand;
  let label: VerdictLabel;
  let probability: number;
  let abstained = false;
  // Nothing found either way is not evidence of anything: a person decides, whatever the base rate says.
  const anything = ev.some((e) => ok(e) && e.strength > 0);
  if (!anything) {
    label = "unverified";
    abstained = true;
    probability = Math.max(p, 1 - p);
  } else if (p >= hi) {
    // Strong evidence against it but no single mechanism: a decided "unverified", not an abstention.
    label = mechanism(f, J.mechanismFloor) ?? "unverified";
    probability = p;
  } else if (p <= lo) {
    label = "likely_authentic";
    probability = 1 - p;
  } else {
    label = "unverified";
    abstained = true;
    probability = Math.max(p, 1 - p);
  }
  // The records that moved the score most, strongest first.
  const top = ev
    .filter((e) => ok(e) && e.strength > 0)
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 3);
  const { en, hi: hiText } = explain(label, probability, abstained, top, ev);
  return {
    label,
    probability: Math.round(probability * 1000) / 1000,
    abstained,
    topEvidenceIds: top.map((e) => e.id),
    explanationEn: en,
    explanationHi: hiText,
    modelVersion: J.version,
  };
}
