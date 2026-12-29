/**
 * How strongly one piece of content belongs to one story, using the monitor's
 * own scoring. This adds no new logic: the total is NarrativeClusterer.score,
 * the threshold is its join threshold, the likely parent is the lineage's
 * cheapest edge, and the change labels come from labelEdge. It only splits the
 * score into the signals a person can watch, and says which band it falls in.
 *
 * Nothing here changes engine state: the story is scored, never joined.
 */
import type { MutationLabel } from "../contracts";
import { hamming64, hashSimilarity } from "../fingerprint/hamming";
import { CONTENT_CHANGES } from "../lineage/journey";
import { labelEdge } from "../lineage/edgeLabel";
import { edgeCost } from "../lineage/tree";
import type { NarrativeClusterer, NarrativeState } from "../narratives/cluster";
import type { EnginePost } from "../narratives/features";

export type SignalStatus = "ok" | "not_checked";

export interface MatchSignal {
  /** 0..1 as the clusterer scores it (meaning is already scaled between its floor and ceiling). */
  score: number;
  status: SignalStatus;
  /** Why the signal did not run, when it did not. */
  note?: string;
}

/**
 * same: joins the story and changes nothing the lineage counts as a change, so it inherits the verdict.
 * mutated: joins the story as a changed version, so the router re-checks that branch.
 * new: below the join threshold, so the monitor would start a new story.
 * unsure: below it too, but the meaning was never compared and the text names the same places or organisations,
 *   so the score says too little to call it a different story.
 */
export type MatchBand = "same" | "mutated" | "new" | "unsure";

export interface MatchResult {
  storyId: string;
  total: number;
  joinThreshold: number;
  band: MatchBand;
  signals: { text: MatchSignal; meaning: MatchSignal; entities: MatchSignal; image: MatchSignal };
  /** Places, organisations and events the text names that the story names too (gazetteer ids). */
  sharedNames: string[];
  /** The member this content most likely came from, when it would join. */
  parentPostId: string | null;
  /** Content changes from that parent (crop, recaption, translation, date edit, overlay). */
  changes: MutationLabel[];
}

/** Text and image fingerprint similarity, scored separately the way the clusterer scores them together. */
function fingerprintParts(clusterer: NarrativeClusterer, p: EnginePost, n: NarrativeState) {
  let text = 0;
  let image = 0;
  const members = n.members;
  const start = Math.max(0, members.length - clusterer.cfg.fingerprintWindow);
  const hasText = p.post.text.trim().length > 0;
  for (let i = start; i < members.length; i++) {
    const m = members[i];
    if (hasText && m.post.text.trim().length > 0) text = Math.max(text, hashSimilarity(hamming64(p.f.simhash, m.f.simhash), 4, 20));
    for (const pi of p.f.images)
      for (const mi of m.f.images) {
        if (pi.sha256 === mi.sha256) {
          image = 1;
          continue;
        }
        let d = 64;
        for (const v of mi.variants) d = Math.min(d, hamming64(pi.phash, v));
        for (const v of pi.variants) d = Math.min(d, hamming64(mi.phash, v));
        image = Math.max(image, hashSimilarity(d, 4, 14));
      }
  }
  return { text, image };
}

export function matchToStory(
  clusterer: NarrativeClusterer,
  story: NarrativeState,
  input: EnginePost,
  opts: { hasEmbedding: boolean; embeddingNote?: string },
): MatchResult {
  const { total, parts } = clusterer.score(input, story);
  const fp = fingerprintParts(clusterer, input, story);
  const hasText = input.post.text.trim().length > 0;
  const hasImage = input.f.images.length > 0;

  // Names are compared as names. The clusterer also ignores them when the text leaves out the story's topic
  // words, which is right for joining posts but is not "names no shared place", so it is said separately.
  const frequent = Math.max(1, Math.floor(story.members.length * 0.15));
  const sharedNames = input.f.entities.filter((e) => !e.startsWith("topic:") && (story.entityCounts.get(e) ?? 0) >= frequent);
  const nameScore = clusterer.entitySim(input, story);

  const signals: MatchResult["signals"] = {
    text: hasText ? { score: fp.text, status: "ok" } : { score: 0, status: "not_checked", note: "No text to fingerprint." },
    meaning: opts.hasEmbedding
      ? { score: parts.embedding, status: "ok" }
      : { score: 0, status: "not_checked", note: opts.embeddingNote ?? "The meaning model has not run for this text." },
    entities:
      input.f.entities.length > 0
        ? { score: nameScore, status: "ok", ...(nameScore > 0 && parts.entity === 0 ? { note: "Same names, but none of the story's topic words, so they add nothing to the match." } : {}) }
        : { score: 0, status: "ok", note: "No place, organisation or event named." },
    image: hasImage ? { score: fp.image, status: "ok" } : { score: 0, status: "not_checked", note: "No image." },
  };

  const joinThreshold = clusterer.cfg.joinThreshold;
  if (total < joinThreshold || story.members.length === 0) {
    const unsure = !opts.hasEmbedding && hasText && sharedNames.length > 0;
    return { storyId: story.id, total, joinThreshold, band: unsure ? "unsure" : "new", signals, sharedNames, parentPostId: null, changes: [] };
  }

  // The lineage would give it the cheapest earlier member as parent.
  let parent: EnginePost | null = null;
  let best = Infinity;
  for (const m of story.members) {
    if (m.t > input.t) continue;
    const c = edgeCost(m, input);
    if (c < best) {
      best = c;
      parent = m;
    }
  }
  const changes = parent ? labelEdge(parent, input).filter((l) => CONTENT_CHANGES.includes(l)) : [];
  return {
    storyId: story.id,
    total,
    joinThreshold,
    band: changes.length ? "mutated" : "same",
    signals,
    sharedNames,
    parentPostId: parent?.post.id ?? null,
    changes,
  };
}
