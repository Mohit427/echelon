/**
 * Is this text one of the stories Echelon is already watching, and what does that story's verdict say about it?
 * Scores with the clusterer (matchToStory) and joins nothing. The verdict is only passed on when the text
 * repeats a version that carries it: a denial, a question, an edit, the untouched original, and a match by
 * meaning alone each get their own answer.
 */
import { deniesClaim } from "../claims/denial";
import { doubtsClaim, readStance } from "../claims/stance";
import { labelEdge } from "../lineage/edgeLabel";
import type { Journey } from "../lineage/journey";
import type { NarrativeClusterer, NarrativeState } from "../narratives/cluster";
import type { EnginePost } from "../narratives/features";
import type { BorrowedMeaning } from "./borrow";
import { matchToStory } from "./match";

/**
 * repeats: says what the matched post says. changed: same story, but a date or number differs.
 * original: the untouched first version of a story that was later edited into something false.
 * denies / asks: about the story, without claiming it. similar: close in meaning only.
 */
export type WatchedRelation = "repeats" | "changed" | "original" | "denies" | "asks" | "similar";

export interface WatchedStory {
  id: string;
  state: NarrativeState;
  journey: Journey;
  /** From headlineOf. */
  misleadingVersions: string[];
}

export interface WatchedMatch {
  storyId: string;
  relation: WatchedRelation;
  /** The words that made it a denial or a question. */
  cue: string | null;
  matchedPostId: string;
  score: number;
}

const numbers = (t: string) => [...new Set(t.match(/\p{N}+/gu) ?? [])].sort().join("|");

export function findWatched(clusterer: NarrativeClusterer, input: EnginePost, stories: WatchedStory[], opts: { borrowed: BorrowedMeaning | null; hasEmbedding: boolean }): WatchedMatch | null {
  let best: { s: WatchedStory; total: number; parent: string | null } | null = null;
  for (const s of stories) {
    const m = matchToStory(clusterer, s.state, input, { hasEmbedding: opts.hasEmbedding });
    if (m.total >= m.joinThreshold && (!best || m.total > best.total)) best = { s, total: m.total, parent: m.parentPostId };
  }
  if (!best) return null;
  const { s } = best;
  const lender = opts.borrowed && s.state.members.find((m) => m.post.id === opts.borrowed!.from.post.id);
  const matched = lender ?? s.state.members.find((m) => m.post.id === best.parent);
  if (!matched) return null;
  const answer = (relation: WatchedRelation, cue: string | null = null): WatchedMatch => ({ storyId: s.id, relation, cue, matchedPostId: matched.post.id, score: Math.min(1, best.total) });

  const text = input.post.text;
  const exact = lender && opts.borrowed!.kind === "exact";
  const denial = exact ? null : deniesClaim(text, matched.post.text);
  const own = readStance(text);
  if (denial || own.stance === "refutes") return answer("denies", denial ?? own.cue);
  if (own.stance === "discusses" || doubtsClaim(text)) return answer("asks", own.cue);
  const version = s.journey.steps.find((x) => x.postIds.includes(matched.post.id))?.versionId;
  if (!lender) return answer("similar");
  if (!exact && (labelEdge(matched, input).includes("date_edit") || numbers(text) !== numbers(matched.post.text))) return answer("changed");
  if (s.misleadingVersions.length && version && !s.misleadingVersions.includes(version)) return answer("original");
  return answer("repeats");
}
