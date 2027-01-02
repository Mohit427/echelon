/**
 * Reads an inspection report into one call and a list of findings, strongest first.
 * Rules, not a model: each finding names the check, what it saw, and how strong that is.
 */
import { ratingOf } from "@/engine/claims/live";
import { THRESHOLDS, type ClaimVerdict, type Score, type TextInspection } from "./types";
import type { InspectReport } from "./client";
import { bestMatch, type WatchedMatch, type WordsFrom } from "./watched";

export type Severity = "fake" | "suspect" | "clean" | "unknown";
export type Call = "known_story" | "words_unread" | "ai_generated" | "deepfake" | "voice_clone" | "false_claim" | "misleading" | "possibly_ai" | "no_signs" | "claims_hold" | "unverified" | "not_checked";

export interface Finding {
  id: string;
  check: string;
  /** What the check saw, in plain words. */
  reading: string;
  severity: Severity;
  /** 0 to 1 when the check gives a score. */
  score: number | null;
  /** Where the line between "no sign" and "flagged" sits, for the meter. */
  threshold: number | null;
  by: string;
}

export interface ReportCall {
  call: Call;
  severity: Severity;
  headline: string;
  /** One sentence a non-expert can follow. */
  line: string;
  findings: Finding[];
  notChecked: { check: string; why: string }[];
  /** The watched story the words belong to, whatever the call rests on. */
  story: { from: WordsFrom; match: WatchedMatch; line: string } | null;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
/** Findings about what the words claim, as opposed to how the media looks. */
const CLAIM = /^(?:[csw]\d|fc)/;
const RANK: Record<Severity, number> = { fake: 3, suspect: 2, clean: 1, unknown: 0 };

function scoreFinding(id: string, check: string, s: Score | undefined, threshold: number, by: string, words: { hi: string; mid?: string; lo: string }, possible?: number): Finding | null {
  if (!s || s.status !== "ok" || s.score === null) return null;
  const sev: Severity = s.score >= threshold ? "fake" : possible !== undefined && s.score >= possible ? "suspect" : "clean";
  const reading = sev === "fake" ? words.hi : sev === "suspect" ? (words.mid ?? words.hi) : words.lo;
  return { id, check, reading: `${reading} (${pct(s.score)})`, severity: sev, score: s.score, threshold, by };
}

function claimFindings(t: TextInspection | undefined, prefix: string, label: string): Finding[] {
  if (!t || t.status !== "ok") return [];
  const sev: Record<ClaimVerdict, Severity> = { false: "fake", misleading: "suspect", true: "clean", unverified: "unknown" };
  const say: Record<ClaimVerdict, string> = { false: "Sources say this is false", misleading: "True in part, but misleading", true: "Sources confirm it", unverified: "No reliable reporting either way" };
  return t.claims.map((c, i) => ({ id: `${prefix}${i}`, check: `${label}: “${c.claim}”`, reading: t.provider === "trusted" && c.why ? c.why : `${say[c.verdict]}. ${c.why}`.trim(), severity: sev[c.verdict], score: null, threshold: null, by: t.provider === "trusted" ? "Wikipedia, read by two language models that must quote it" : "Gemini with Google Search" }));
}

export function readReport(r: InspectReport): ReportCall {
  const f: Finding[] = [];
  const notChecked: { check: string; why: string }[] = [];
  const skip = (check: string, s: Score | undefined) => s && s.status === "not_checked" && notChecked.push({ check, why: s.note ?? "It could not run." });

  if (r.metadata?.aiMarker) f.push({ id: "meta", check: "File metadata", reading: r.metadata.aiMarker, severity: "fake", score: null, threshold: null, by: "Read in your browser" });
  else if (r.metadata && !r.metadata.stripped && r.metadata.camera)
    f.push({ id: "meta", check: "File metadata", reading: `Says it was taken on a ${r.metadata.camera}${r.metadata.software ? `, saved by ${r.metadata.software}` : ""}. Metadata can be edited, so this is weak evidence.`, severity: "unknown", score: null, threshold: null, by: "Read in your browser" });

  const img = r.image;
  if (img) {
    const gen = img.generators[0] && img.generators[0].score >= 0.3 ? `, most like ${img.generators[0].name.replace(/_/g, " ")}` : "";
    const a = scoreFinding("ai", "AI-generated image", img.aiGenerated, THRESHOLDS.aiLikely, "Sightengine", { hi: `Likely made by an AI image model${gen}`, mid: "Possibly AI-made: some signs, not conclusive", lo: "No sign of AI generation" }, THRESHOLDS.aiPossible);
    const d = scoreFinding("df", "Face swap (deepfake)", img.deepfake, THRESHOLDS.deepfake, "Sightengine", { hi: "A face looks swapped or synthesised", lo: "No face swap found (or no clear face)" });
    if (a) f.push(a);
    // Two detectors that agree make the call; the second alone only asks for a person (it flags some real photos).
    const own = img.own?.status === "ok" ? img.own.score : null;
    if (own !== null && own !== undefined) {
      const agree = own >= THRESHOLDS.ownAiSure && (img.aiGenerated.score ?? 0) >= THRESHOLDS.aiPossible;
      const severity: Severity = agree ? "fake" : own >= THRESHOLDS.ownAi ? "suspect" : "clean";
      const reading = severity === "fake" ? "Likely AI-made: both detectors point the same way" : severity === "suspect" ? "Possibly AI-made. One detector alone can be wrong, so a person should look" : "No sign of AI generation";
      f.push({ id: "own", check: "AI-generated image, second detector", reading: `${reading} (${pct(own)})`, severity, score: own, threshold: THRESHOLDS.ownAi, by: "Community Forensics (run on this server)" });
    }
    if (d) f.push(d);
    skip("AI-generated image", img.aiGenerated);
    skip("AI-generated image, second detector", img.own);
    skip("Face swap (deepfake)", img.deepfake);
  }
  const vid = r.video;
  if (vid) {
    const n = vid.frames.length;
    const over = (k: "deepfake" | "aiGenerated", th: number) => vid.frames.filter((x) => (x[k] ?? 0) >= th).length;
    const d = scoreFinding("vdf", "Face swap in the video (deepfake)", vid.deepfake, THRESHOLDS.deepfake, "Sightengine", { hi: `Faces look swapped in ${over("deepfake", THRESHOLDS.deepfake)} of ${n} frames checked`, lo: `No face swap in ${n} frames checked` });
    const a = scoreFinding("vai", "AI-generated video", vid.aiGenerated, THRESHOLDS.aiLikely, "Sightengine", { hi: `Frames look made by an AI video model (${over("aiGenerated", THRESHOLDS.aiLikely)} of ${n})`, mid: "Some frames look AI-made, not conclusive", lo: `No sign of AI generation in ${n} frames` }, THRESHOLDS.aiPossible);
    const v = scoreFinding("voice", "Cloned or synthetic voice", vid.voiceClone, THRESHOLDS.voice, "Sightengine", { hi: "The voice sounds machine-made", lo: "The voice sounds human" });
    for (const x of [d, a, v]) if (x) f.push(x);
    skip("Face swap in the video (deepfake)", vid.deepfake);
    skip("AI-generated video", vid.aiGenerated);
    skip("Cloned or synthetic voice", vid.voiceClone);
  }
  if (r.transcript?.status === "not_checked") notChecked.push({ check: "What is said in the video", why: r.transcript.note ?? "It could not be transcribed." });

  f.push(...claimFindings(r.text, "c", "Claim"), ...claimFindings(r.spoken, "s", "Said in the video"), ...claimFindings(r.written, "w", "Written in the image"));
  const rated = { false: "fake", misleading: "suspect", true: "clean" } as const;
  for (const [from, t] of [r.text, r.spoken, r.written].entries()) {
    if (t && t.status === "not_checked" && !notChecked.some((n) => n.check === "Claims against Wikipedia")) notChecked.push({ check: "Claims against Wikipedia", why: t.note ?? "It could not run." });
    for (const [i, fc] of (t?.factChecks ?? []).entries()) {
      const rating = fc.verdict === undefined ? ratingOf(fc.rating) : fc.verdict;
      f.push({ id: `fc${from}-${i}`, check: `Published fact-check by ${fc.publisher}`, reading: `Rated “${fc.rating}”: ${fc.claim}`, severity: rating ? rated[rating] : "unknown", score: null, threshold: null, by: "Google Fact Check Tools" });
    }
  }

  f.sort((a, b) => RANK[b.severity] - RANK[a.severity] || (b.score ?? 0) - (a.score ?? 0));
  const top = f[0];
  const has = (id: string, sev: Severity = "fake") => f.find((x) => (x.id === id || x.id.startsWith(id)) && x.severity === sev);
  const story = bestMatch(r.watched);
  const texts = [r.text, r.spoken, r.written].filter((t): t is TextInspection => !!t);
  const compared = Math.max(0, ...Object.values(r.watched ?? {}).map((a) => a?.compared ?? 0));
  const factChecked = texts.some((t) => t.factCheckSearched);
  const hasWords = r.ocr?.status === "ok" || (!!r.input.text && r.input.fileType !== null);
  const caution = texts.find((t) => t.caution)?.caution ?? null;
  let call: Call;
  // A watched story's own verdict comes first when the words repeat it: it rests on far more than this one upload.
  if (story?.reading.carries === "fake" || story?.reading.carries === "misleading") call = "known_story";
  else if (has("meta") || has("ai") || has("own") || has("vai")) call = "ai_generated";
  else if (has("df") || has("vdf")) call = "deepfake";
  else if (has("voice")) call = "voice_clone";
  else if (has("c") || has("s") || has("w") || has("fc")) call = "false_claim";
  else if (has("c", "suspect") || has("s", "suspect") || has("w", "suspect") || has("fc", "suspect")) call = "misleading";
  else if (story) call = "known_story";
  else if (has("ai", "suspect") || has("own", "suspect") || has("vai", "suspect")) call = "possibly_ai";
  // An unproven claim is not cleared just because the picture around it looks untouched, nor a message that uses a true fact as bait.
  else if (caution || f.some((x) => /^[csw]\d/.test(x.id) && x.severity === "unknown")) call = "unverified";
  else if (f.some((x) => CLAIM.test(x.id)) && f.filter((x) => CLAIM.test(x.id) && !(x.id.startsWith("fc") && x.severity === "unknown")).every((x) => x.severity === "clean") && f.some((x) => CLAIM.test(x.id) && x.severity === "clean")) call = "claims_hold";
  // Words nobody could read, and words nothing was found about, are never answered with what the picture looks like.
  else if (r.ocr?.status === "failed" && !r.input.text) call = "words_unread";
  else if (hasWords) call = "unverified";
  else if (f.some((x) => x.severity === "clean")) call = "no_signs";
  else if (f.length || (texts.length && (compared > 0 || factChecked))) call = "unverified";
  else call = "not_checked";

  const picture = f.some((x) => /^v?(ai|df)$/.test(x.id) && x.severity === "clean") && !has("own", "suspect") ? " The picture itself shows no sign of AI or a face swap, but that says nothing about whether its message is true." : "";
  const searched = [compared ? `the ${compared} stories it is watching` : null, factChecked ? "published fact-checks" : null, texts.some((t) => t.status === "ok") ? (texts.some((t) => t.provider === "trusted") ? "Wikipedia" : "the web") : null].filter(Boolean);
  const list = searched.length > 1 ? `${searched.slice(0, -1).join(", ")} and ${searched[searched.length - 1]}` : searched[0];
  const webDown = texts.find((t) => t.status === "not_checked");
  const limited = /free limit/.test(webDown?.note ?? "");
  const unproven = caution
    ? caution
    : list
    ? `Echelon looked in ${list} and found nothing that settles it.${limited ? " The comparison with Wikipedia did not run, because a free limit is reached for now." : webDown ? " The comparison with Wikipedia could not finish just now; try again in a minute." : ""} That does not make it true or false: treat it as unproven, and don't forward it until a source you trust confirms it.${picture}`
    : `No reliable source confirms or denies it yet. Treat it as unproven and don't forward it until it is.${picture}`;

  const TEXT: Record<Call, { h: string; sev: Severity }> = {
    known_story: { h: story?.reading.headline ?? "", sev: story?.reading.severity ?? "unknown" },
    words_unread: { h: "The words in this image were not checked", sev: "unknown" },
    ai_generated: { h: "Likely AI-generated", sev: "fake" },
    deepfake: { h: "Likely a deepfake", sev: "fake" },
    voice_clone: { h: "Likely a cloned voice", sev: "fake" },
    false_claim: { h: "Likely false", sev: "fake" },
    misleading: { h: "Misleading", sev: "suspect" },
    possibly_ai: { h: "Possibly AI-made", sev: "suspect" },
    no_signs: { h: "No sign of AI or a face swap", sev: "clean" },
    claims_hold: { h: "The claims check out", sev: "clean" },
    unverified: { h: "Unproven: nothing settles it yet", sev: "unknown" },
    not_checked: { h: "Nothing could be checked", sev: "unknown" },
  };
  const line =
    call === "not_checked"
      ? notChecked[0]?.why ?? "No check could run on this upload."
      : call === "unverified"
        ? unproven
        : call === "known_story"
          ? story!.reading.line
          : call === "words_unread"
            ? `Echelon could not read them, so nothing is known about what they say. Type or paste the message below to check it.${picture}`
            : call === "no_signs"
              ? `The checks that ran found nothing wrong. That is not proof it is genuine: a skilled fake can pass them.${r.ocr?.status === "empty" ? " No words were found in the image; if it has a message, type it below to check it." : ""}`
              : call === "claims_hold" && r.input.fileType
                ? `${top?.reading ?? ""} This is about the words only: it does not show that the ${r.input.fileType} is from that event.`
                : (top?.reading ?? "");
  return { call, severity: TEXT[call].sev, headline: TEXT[call].h, line, findings: f, notChecked, story: story && { from: story.from, match: story.match, line: story.reading.line } };
}
