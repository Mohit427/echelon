/**
 * Live fact-checks: published ClaimReview records found by searching the dropped text.
 * The search engine returns anything that shares words; this decides which records are
 * really about the same claim, and what each fact-checker's free-text rating means.
 */
import { claimWords } from "../hooks/borrow";

export interface LiveFactCheck {
  claim: string;
  claimant: string | null;
  claimDate: string | null;
  publisher: string;
  site: string | null;
  url: string;
  title: string | null;
  rating: string;
  reviewDate: string | null;
  lang: string | null;
}

/** A record judged to be about the post's claim, with how close it is (0..1). */
export interface LiveMatch extends LiveFactCheck {
  relevance: number;
  /** "meaning" when the meaning model compared them, "words" when only shared words did. */
  by: "meaning" | "words";
  verdict: Rating;
}

export type Rating = "false" | "misleading" | "true" | null;

const STOP = new Set(
  "the a an and or but of to in on at for from by with is are was were be been being it its this that these those you your we our they their he she his her him them not no do does did have has had will would can could should shall may might must all any some just now today tonight very more most than then there here what who whom when how why so if as into about after before up out over only also please everyone everybody people friends family group groups forward forwarded share sharing message msg news urgent breaking alert viral watch must pass send immediately asap next last new really sure confirmed says said told".split(" "),
);

/**
 * Search phrases. The fact-check search matches keywords, not sentences, so the queries are
 * the post's content words (the first eight, then the first five), and the cleaned post itself.
 */
export function queriesFor(text: string): string[] {
  const clean = text
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = clean
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w.toLowerCase()));
  const clip = (s: string) => (s.length <= 160 ? s : s.slice(0, 160).replace(/\s+\S*$/, ""));
  return [...new Set([words.slice(0, 8).join(" "), words.slice(0, 5).join(" "), clip(clean)])].filter((q) => q.split(" ").length >= 2).slice(0, 3);
}

// Fact-checkers write ratings in their own words and languages. Order matters: "partly false" is misleading, not false.
const MISLEADING =
  /partly false|partially false|half[- ]true|mixture|mixed|missing context|lacks context|needs context|out of context|misleading|misrepresent|exaggerat|distort|miscaption|altered|manipulated|doctored|edited|cherry|partly true|mostly true but|satire|old (video|photo|image)|भ्रामक|आंशिक|संदर्भ/i;
const FALSE = /mostly false|false|fake|hoax|incorrect|wrong|not true|untrue|pants on fire|fabricat|baseless|no evidence|scam|debunk|myth|four pinocchios|गलत|ग़लत|फर्जी|फ़र्ज़ी|झूठ|असत्य/i;
const TRUE = /^(true|correct|accurate|mostly true|real|genuine|confirmed|सच|सही)\b/i;

/** What a fact-checker's free-text rating means; null when it is neither (unproven, satire label, explainer). */
export function ratingOf(textual: string): Rating {
  const t = textual.trim();
  if (MISLEADING.test(t)) return "misleading";
  // "Not false" is not a denial; without this the word "false" inside it would count.
  if (/\bnot\s+(false|fake)\b/i.test(t)) return null;
  if (FALSE.test(t)) return "false";
  if (TRUE.test(t)) return "true";
  return null;
}

/**
 * Thresholds, set on a small real sample (about 20 ClaimReview records for 6 well-known false
 * claims): with multilingual-e5-small, records about the same claim scored 0.89-0.96 and
 * off-topic ones 0.82-0.89. Revisit with more data.
 */
export const LIVE = {
  /** Same claim by meaning alone. */
  cosine: 0.905,
  /** Same claim by meaning plus words: at least this close, and sharing words below. */
  cosineWithWords: 0.89,
  wordsShared: 2,
  wordsOverlap: 0.5,
  /** Without the meaning model (rare: the search itself needs the network): words only, stricter. */
  wordsOnlyShared: 3,
  wordsOnlyOverlap: 0.6,
} as const;

function cosine(a: Float32Array, b: Float32Array) {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += a[i] * b[i];
  return d;
}

/**
 * Records about the post's claim, best first. With meaning vectors (post and records embedded
 * by the same model), closeness is by meaning, helped by shared words; otherwise by the record's
 * claim words found in the post, more strictly and with less weight.
 */
export function relevantChecks(
  post: { text: string; embedding: Float32Array | null },
  records: (LiveFactCheck & { embedding?: Float32Array | null })[],
  nameWords: Set<string> = new Set(),
): LiveMatch[] {
  const mine = claimWords(post.text, nameWords);
  const out: LiveMatch[] = [];
  for (const r of records) {
    const theirs = claimWords(r.claim, nameWords);
    const shared = [...theirs].filter((w) => mine.has(w)).length;
    const overlap = theirs.size ? shared / theirs.size : 0;
    const verdict = ratingOf(r.rating);
    if (post.embedding && r.embedding) {
      const c = cosine(post.embedding, r.embedding);
      const same = c >= LIVE.cosine || (c >= LIVE.cosineWithWords && shared >= LIVE.wordsShared && overlap >= LIVE.wordsOverlap);
      // 0.89 -> 0.5, 0.96 and above -> 1.
      if (same) out.push({ ...r, relevance: Math.min(1, Math.max(0.5, 0.5 + ((c - 0.89) / 0.07) * 0.5)), by: "meaning", verdict });
    } else if (shared >= LIVE.wordsOnlyShared && overlap >= LIVE.wordsOnlyOverlap) out.push({ ...r, relevance: 0.5 * overlap, by: "words", verdict });
  }
  // Rated records first (they can count), then the closest.
  return out.sort((a, b) => Number(b.verdict !== null) - Number(a.verdict !== null) || b.relevance - a.relevance);
}
