/**
 * Meaning for an upload when the meaning model cannot run (offline, blocked, or
 * still downloading). The clusterer needs a meaning vector to consider any
 * story at all, so without one every text-only upload would start a new story.
 *
 * Instead, borrow the vector of a post the feed already holds, but only when
 * the upload is unmistakably a copy of it:
 *  - exact: the same words once case, punctuation and emoji are ignored; or
 *  - near: the text fingerprints are close; or
 *  - same claim: most of the upload's claim words (not names) appear in it.
 * Both near kinds must also name at least one of the same places,
 * organisations or events (a shared topic like "tap water" is not enough).
 * Anything looser borrows nothing, and the upload is matched on fingerprints
 * and names alone, as before. The worker says which post lent its meaning.
 */
import { hamming64 } from "../fingerprint";
import type { EnginePost } from "../narratives/features";

export interface BorrowedMeaning {
  from: EnginePost;
  kind: "exact" | "near" | "same_claim";
  /** Differing bits out of 64 between the two text fingerprints. */
  distance: number;
  /** Share of the upload's claim words (not names) that the known post also uses. */
  overlap: number;
}

/** Defaults tuned on reworded seed forwards (see borrow.test.ts). */
export const BORROW = { maxDistance: 14, minEntities: 1, minOverlap: 0.6, minSharedWords: 3 } as const;

const STOP = new Set(
  "the a an and or but of to in on at for from by with is are was were be been it its this that these those you your we our they their he she his her not no do does did have has had will would can could should all any some just now today very more most than then there here what who when how why so if as into about after before up out over only also".split(" "),
);

export function normalizeText(t: string): string {
  return t
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Light English stemming, enough that "poisoned" and "poison" agree. Other scripts pass through. */
function stem(w: string): string {
  if (!/^[a-z]+$/.test(w) || w.length < 5) return w;
  return w.replace(/(ings?|edly|ed|es|s)$/, "");
}

/** The words that carry the claim: no stop words, no words from names (places, organisations). */
export function claimWords(text: string, nameWords: Set<string>): Set<string> {
  return new Set(
    normalizeText(text)
      .split(" ")
      .filter((w) => w.length > 2 && !STOP.has(w) && !nameWords.has(w))
      .map(stem),
  );
}

export function borrowMeaning(
  upload: { text: string; simhash: bigint; entities: string[] },
  known: EnginePost[],
  opts: { nameWords?: Set<string>; maxDistance?: number; minEntities?: number; minOverlap?: number; minSharedWords?: number } = {},
): BorrowedMeaning | null {
  const { maxDistance, minEntities, minOverlap, minSharedWords } = { ...BORROW, ...opts };
  const nameWords = opts.nameWords ?? new Set<string>();
  const norm = normalizeText(upload.text);
  if (!norm) return null;
  const mine = new Set(upload.entities);
  const words = claimWords(upload.text, nameWords);
  let best: BorrowedMeaning | null = null;
  const better = (a: BorrowedMeaning, b: BorrowedMeaning | null) =>
    !b || a.overlap > b.overlap || (a.overlap === b.overlap && (a.distance < b.distance || (a.distance === b.distance && a.from.t < b.from.t)));
  for (const k of known) {
    if (normalizeText(k.post.text) === norm) return { from: k, kind: "exact", distance: 0, overlap: 1 };
    // Both kinds of near match must name at least one of the same places or organisations.
    if (k.f.entities.filter((e) => mine.has(e) && !e.startsWith("topic:")).length < minEntities) continue;
    const distance = hamming64(upload.simhash, k.f.simhash);
    const theirs = claimWords(k.post.text, nameWords);
    let shared = 0;
    for (const w of words) if (theirs.has(w)) shared++;
    const overlap = words.size ? shared / words.size : 0;
    let cand: BorrowedMeaning | null = null;
    if (distance <= maxDistance) cand = { from: k, kind: "near", distance, overlap };
    else if (overlap >= minOverlap && shared >= minSharedWords) cand = { from: k, kind: "same_claim", distance, overlap };
    if (cand && better(cand, best)) best = cand;
  }
  return best;
}
