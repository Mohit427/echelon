/**
 * Which post a story is headlined with. Usually its first post. But when a true post was edited into a lie
 * along the way, the first post is the truth, and showing it under a "Fake" badge accuses the wrong words.
 * Then the headline is the earliest changed version the evidence against the story points at.
 * Read from the evidence records only: no story ids, no ground truth.
 */
import type { Evidence, Post, Verdict } from "../contracts";
import { callOf } from "../contracts/call";
import { readStance } from "../claims/stance";
import type { Journey } from "../lineage/journey";

export interface Headline {
  postId: string;
  /** Versions that carry the misleading change, and everything made from them. Empty when the first post is the headline. */
  misleadingVersions: string[];
}

/** Evidence that a later version changed the first post. */
const CHANGES = new Set(["image_edit_lineage", "image_text_changed", "date_changed"]);

export function headlineOf(journey: Journey, posts: Post[], verdict: Pick<Verdict, "label" | "abstained"> | null, evidence: Evidence[]): Headline {
  const first: Headline = { postId: journey.rootPostId, misleadingVersions: [] };
  if (!verdict) return first;
  const call = callOf(verdict.label, verdict.abstained);
  if (call !== "fake" && call !== "misleading") return first;

  const against = evidence.filter((e) => e.status === "ok" && e.direction === "supports_false" && e.strength > 0);
  const strongest = (test: (e: Evidence) => boolean) => Math.max(0, ...against.filter(test).map((e) => e.strength));
  const trustedStart = evidence.some((e) => e.signal === "patient_zero" && e.status === "ok" && e.direction === "supports_true");
  // An old photo passed off as new, or a group pushing the story, makes the first post part of the lie.
  if (!trustedStart && (verdict.label === "coordinated_campaign" || strongest((e) => e.signal === "archive_match") >= Math.max(0.01, strongest((e) => CHANGES.has(e.signal))))) return first;

  const byId = new Map(posts.map((p) => [p.id, p]));
  const firstVersion = journey.steps.find((s) => s.postIds.includes(journey.rootPostId))?.versionId;
  const versionOf = (postId: string) => journey.steps.find((s) => s.postIds.includes(postId))?.versionId;
  // A fact-check against a later version counts too, but only when a trusted account vouches for the first post.
  const pointing = against.filter((e) => CHANGES.has(e.signal) || (trustedStart && (e.signal === "fact_check_match" || e.signal === "contradiction")));
  const changed = [...new Set(pointing.flatMap((e) => e.postIds))].filter((id) => byId.has(id) && versionOf(id) !== undefined && versionOf(id) !== firstVersion);
  const readable = changed
    .map((id) => byId.get(id)!)
    .filter((p) => p.text.trim() && readStance(p.text).stance === "repeats")
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
  if (!readable.length) return first;
  const lang = byId.get(journey.rootPostId)?.lang;
  const pick = readable.find((p) => p.lang === lang) ?? readable[0];

  // Steps are listed parents first, so one pass carries the change down to every copy and translation.
  const bad = new Set(changed.map((id) => versionOf(id)!));
  const badSteps = new Set<string>();
  for (const s of journey.steps)
    if (bad.has(s.versionId) || (s.parent && badSteps.has(s.parent))) {
      badSteps.add(s.id);
      bad.add(s.versionId);
    }
  return { postId: pick.id, misleadingVersions: [...bad] };
}
