/**
 * Explanations a non-expert can follow, built from evidence alone, so they always exist and never
 * say more than the evidence does (prompt section 3.8). A language model may later reword or
 * translate one; any number it adds that is not here gets its answer rejected and this text shown.
 */
import type { Evidence, Verdict } from "../contracts";
import { callOf, CALL_EN, type Call } from "../contracts/call";
import type { AgentStep } from "../agent/planner";

export interface ReliabilityBin {
  from: number;
  to: number;
  n: number;
  observed: number | null;
}

/** What picture goes with a piece of evidence (the UI draws it). */
export type Picture = "side_by_side" | "text_diff" | "official_post" | "spread_timeline" | "archive_match" | "accounts" | "none";

export interface ExplainedEvidence {
  id: string;
  line: string;
  strength: number;
  picture: Picture;
  postIds: string[];
}

export interface Explanation {
  call: Call;
  /** One plain line: "Likely fake: an official account denies it, and it is pushed by a burst of new accounts." */
  headline: string;
  confidence: { words: string; percent: number; meaning: string | null };
  top: ExplainedEvidence[];
  notChecked: string[];
  wouldChange: string[];
}

const SHORT: Record<string, string> = {
  contradiction: "an official account denies it",
  image_text_changed: "the words in an earlier copy of the image were changed",
  image_edit_lineage: "the photo was cropped or stamped with new text",
  archive_match: "the photo is old and from somewhere else",
  date_changed: "the date was changed",
  facts_changed: "it changes the facts of the report it came from",
  known_scam: "it is built like a known scam or false cure",
  coordination_score: "it is pushed by a coordinated group of accounts",
  burst_synchrony: "accounts posted it within seconds of each other",
  new_accounts: "most posters are brand-new accounts",
  fact_check_match: "fact-checkers rated it false",
  live_fact_check: "fact-checkers rated it false",
  c2pa: "its content credentials say a generator made it",
  ai_image_detector: "an AI-image probe flags it",
  patient_zero: "it was first posted by an established account",
};

const PICTURE: Record<string, Picture> = {
  contradiction: "official_post",
  image_text_changed: "text_diff",
  image_edit_lineage: "side_by_side",
  archive_match: "archive_match",
  date_changed: "text_diff",
  facts_changed: "text_diff",
  coordination_score: "spread_timeline",
  burst_synchrony: "spread_timeline",
  new_accounts: "accounts",
  patient_zero: "accounts",
};

function confidenceWords(p: number): string {
  if (p >= 0.9) return "very likely";
  if (p >= 0.75) return "likely";
  if (p >= 0.6) return "leaning";
  return "unsure";
}

export function explain(verdict: Verdict, evidence: Evidence[], trace: AgentStep[] = [], reliability: ReliabilityBin[] = []): Explanation {
  const call = callOf(verdict.label, verdict.abstained);
  const flagged = call === "fake" || call === "misleading";
  const ok = evidence.filter((e) => e.status === "ok" && e.strength > 0);
  const against = ok.filter((e) => e.direction === "supports_false").sort((a, b) => b.strength - a.strength);
  const forIt = ok.filter((e) => e.direction === "supports_true").sort((a, b) => b.strength - a.strength);
  const lead = flagged ? against : call === "looks_real" ? forIt : [...against, ...forIt].sort((a, b) => b.strength - a.strength);
  const top = lead.slice(0, 3).map((e) => ({ id: e.id, line: e.reason, strength: e.strength, picture: PICTURE[e.signal] ?? "none", postIds: e.postIds }));

  const reasons = [...new Set(lead.slice(0, 2).map((e) => SHORT[e.signal]).filter(Boolean))];
  const headline =
    call === "needs_human"
      ? ok.length
        ? `Needs a human: the signs point both ways${reasons.length ? ` (${reasons.join("; ")})` : ""}.`
        : "Needs a human: none of the checks found anything either way."
      : `${call === "looks_real" ? "Looks real" : `Likely ${CALL_EN[call].toLowerCase()}`}${reasons.length ? `: ${reasons.join(", and ")}` : ""}.`;

  // What a probability at this level has meant on the validation feed.
  const p = flagged ? verdict.probability : call === "looks_real" ? verdict.probability : Math.max(verdict.probability, 1 - verdict.probability);
  const raw = flagged ? verdict.probability : 1 - verdict.probability;
  const bin = reliability.find((b) => raw >= b.from && (raw < b.to || b.to >= 1) && b.n >= 5 && b.observed !== null);
  const meaning = bin
    ? flagged
      ? `On our validation feed, ${Math.round(bin.observed! * 10)} in 10 posts at this level were fake or misleading.`
      : `On our validation feed, ${Math.round((1 - bin.observed!) * 10)} in 10 posts at this level were real.`
    : null;

  const notChecked = [
    ...new Set([
      ...evidence.filter((e) => e.status !== "ok").map((e) => e.reason),
      ...trace.filter((s) => s.status !== "ok").map((s) => `${s.tool.replace(/_/g, " ")} on ${s.on}: ${s.output}`),
    ]),
  ];

  const has = (sig: string) => ok.some((e) => e.signal === sig);
  const wouldChange: string[] = [];
  if (flagged) {
    if (has("contradiction")) wouldChange.push("The official account withdrawing its denial, or confirming the claim.");
    if (has("image_text_changed") || has("image_edit_lineage")) wouldChange.push("The unedited original turning out to say the same thing.");
    if (has("coordination_score")) wouldChange.push("The accounts turning out to be independent people posting on their own.");
    if (has("archive_match")) wouldChange.push("Proof the photo was taken where and when the posts say.");
  } else if (call === "looks_real") {
    wouldChange.push("An official account denying it.", "An earlier copy of the media from a different time or place.", "A burst of new accounts pushing it.");
  } else {
    if (notChecked.length) wouldChange.push("The checks that could not run (listed above) finding something.");
    wouldChange.push("An official statement about it, either way.", "The original source of the media.");
  }

  return { call, headline, confidence: { words: call === "needs_human" ? "not sure" : confidenceWords(p), percent: Math.round(p * 100), meaning }, top, notChecked, wouldChange };
}
