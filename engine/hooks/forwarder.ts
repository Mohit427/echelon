/**
 * The path of one message forwarded hop by hop through chat groups, laid over
 * the real story. Copies of a forward roughly double each hop, so hop k lands
 * when the real story reached its 2^k-th post. Any real change to the content
 * made in that window (a translation, a date edit) rides along that hop.
 * Echelon catches it at the first hop that lands after the moment the judge,
 * replaying the story with only the posts that existed then, first flagged it.
 */
import type { MutationLabel, Post, VerdictLabel } from "../contracts";
import type { Journey } from "../lineage/journey";

export interface ForwarderGroup {
  id: string;
  name: string;
  members: number;
}

export interface ForwarderStory {
  /** Every post's time, ascending. */
  postTimes: number[];
  /** Real content changes in the story, in time order. */
  changes: { t: number; labels: MutationLabel[]; text: string; lang: "en" | "hi" }[];
  /** When the judge first flagged it, and as what (null: it never flagged it). */
  flaggedT: number | null;
  flaggedLabel: VerdictLabel | null;
}

export interface ForwarderHop {
  hop: number;
  group: ForwarderGroup;
  /** Simulated moment the forward lands. */
  t: number;
  /** People reached in this group, and in total so far. */
  reach: number;
  totalReach: number;
  change: ForwarderStory["changes"][number] | null;
}

export interface ForwarderPath {
  hops: ForwarderHop[];
  /** Hop at which Echelon's counter-card arrives (null when it would not flag this story). */
  catchHop: number | null;
  flaggedLabel: VerdictLabel | null;
  totalReach: number;
  /** People reached after the catch: those the counter-card arrives ahead of. */
  reachAfterCatch: number;
}

export function forwarderPath(story: ForwarderStory, groups: ForwarderGroup[]): ForwarderPath {
  const times = story.postTimes;
  const n = times.length;
  const hops: ForwarderHop[] = [];
  let total = 0;
  let prevT = times[0] ?? 0;
  const used = new Set<ForwarderStory["changes"][number]>();
  groups.forEach((group, i) => {
    const k = i + 1;
    const t = n ? times[Math.min(n - 1, 2 ** k - 1)] : prevT;
    const change = story.changes.find((c) => !used.has(c) && c.t > prevT && c.t <= t) ?? null;
    if (change) used.add(change);
    total += group.members;
    hops.push({ hop: k, group, t, reach: group.members, totalReach: total, change });
    prevT = t;
  });
  const caught = story.flaggedT === null ? null : (hops.find((h) => h.t >= story.flaggedT!) ?? null);
  const before = caught ? caught.totalReach - caught.reach : total;
  return {
    hops,
    catchHop: caught?.hop ?? null,
    flaggedLabel: caught ? story.flaggedLabel : null,
    totalReach: total,
    reachAfterCatch: caught ? total - before : 0,
  };
}

/** Builds the forwarder's view of a story from its posts, journey and replayed flag. */
export function forwarderStory(posts: Post[], journey: Journey, flaggedT: number | null, flaggedLabel: VerdictLabel | null): ForwarderStory {
  const byId = new Map(posts.map((p) => [p.id, p]));
  const changes = journey.steps
    .filter((s) => s.via.kind === "change")
    .map((s) => {
      const p = byId.get(s.firstPostId)!;
      return { t: s.firstT, labels: s.via.kind === "change" ? s.via.labels : [], text: p.text, lang: p.lang };
    })
    .sort((a, b) => a.t - b.t);
  return { postTimes: posts.map((p) => Date.parse(p.createdAt)).sort((a, b) => a - b), changes, flaggedT, flaggedLabel };
}
