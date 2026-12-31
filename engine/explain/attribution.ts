/**
 * Which posts in a flagged story spread the fake, and which do not. A flag on a story must not
 * fall on the people disputing it or on the genuine post the fake was made from:
 *   - disputes, official denials and doubting questions do not spread a claim;
 *   - when the evidence shows an edit (photo cropped or stamped, words changed, date changed),
 *     the posts of the original version (the journey's origin step) are the original, not the fake;
 *   - when a retelling changed a fact, only the posts that carry the change spread it.
 */
import type { Evidence } from "../contracts";
import { hamming64 } from "../fingerprint/hamming";
import type { Journey } from "../lineage/journey";
import type { EnginePost, ImageFeature } from "../narratives/features";
import { officialDenial } from "../claims/contradiction";
import { doubtsClaim, readStance } from "../claims/stance";

const EDIT_SIGNALS = new Set(["image_edit_lineage", "image_text_changed", "date_changed", "facts_changed"]);
/** Signals against the claim itself, which every post repeating it carries. */
const WHOLE_STORY = new Set(["contradiction", "archive_match", "fact_check_match", "live_fact_check", "known_scam", "c2pa"]);

export function spreadsText(text: string): boolean {
  return readStance(text).stance === "repeats" && !officialDenial(text) && !doubtsClaim(text);
}

/**
 * Posts of the version a detected edit was made from. Empty when no edit was found.
 * `members`: the story's posts with their picture fingerprints, so one that shows the untouched picture is
 * not blamed for somebody else's stamped or cropped copy of it.
 */
export function originalPosts(evidence: Evidence[], journey: Journey | null, members: EnginePost[] = []): Set<string> {
  const out = new Set<string>();
  const edits = evidence.filter((e) => e.status === "ok" && e.direction === "supports_false" && EDIT_SIGNALS.has(e.signal));
  if (!edits.length) return out;
  // The earlier copy the planner compared against is named first in image_text_changed.
  for (const e of edits) if (e.signal === "image_text_changed" && e.postIds[0]) out.add(e.postIds[0]);
  if (journey) {
    const edited = new Set(edits.flatMap((e) => e.postIds).filter((id) => !out.has(id)));
    for (const s of journey.steps) if (s.via.kind === "origin" && !s.postIds.some((id) => edited.has(id))) for (const id of s.postIds) out.add(id);
  }
  if (journey && members.length && edits.every((e) => e.signal === "image_edit_lineage") && !evidence.some((e) => e.status === "ok" && e.direction === "supports_false" && e.strength >= 0.3 && WHOLE_STORY.has(e.signal))) {
    const edited = new Set(edits.flatMap((e) => e.postIds));
    const pics = (ids: Set<string>) => members.filter((m) => ids.has(m.post.id)).flatMap((m) => m.f.images);
    const made = pics(edited);
    const from = pics(out);
    const nearest = (m: EnginePost, set: ImageFeature[]) => Math.min(64, ...m.f.images.flatMap((x) => set.map((y) => hamming64(x.phash, y.phash))));
    for (const m of members) if (m.f.images.length && !edited.has(m.post.id) && nearest(m, from) < nearest(m, made)) out.add(m.post.id);
  }
  // The facts check names every post that carries the change, so the rest kept to the report, wherever in
  // the family tree they sit. Unless something else speaks against the claim itself.
  const facts = edits.find((e) => e.id === "claim_check:facts_changed");
  const words = edits.every((e) => e.signal === "facts_changed" || e.signal === "date_changed");
  if (facts && journey && words && !evidence.some((e) => e.status === "ok" && e.direction === "supports_false" && e.strength >= 0.3 && WHOLE_STORY.has(e.signal)))
    for (const s of journey.steps) for (const id of s.postIds) if (!edits.some((e) => e.postIds.includes(id))) out.add(id);
  return out;
}

/** Whether a post in a story flagged Fake or Misleading should carry that flag. */
export function carriesFlag(post: { id: string; text: string }, originals: Set<string>): boolean {
  return !originals.has(post.id) && spreadsText(post.text);
}
