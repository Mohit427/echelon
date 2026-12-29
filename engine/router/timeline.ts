/**
 * Replays a story's verdict through time: at each step, the agents and the judge
 * see only the posts that existed then. This is how "first flagged at T+N" is computed.
 */
import type { Evidence, Verdict, VerdictLabel } from "../contracts";
import type { StoryContext } from "../agents/types";
import { features, misleadingProbability } from "../judge/judge";
import { buildJourney } from "../lineage/journey";
import { buildLineage } from "../lineage/tree";
import type { EnginePost } from "../narratives/features";
import { verifyStory } from "./router";

export interface TimelinePoint {
  t: number;
  posts: number;
  misleading: number;
  label: VerdictLabel;
  abstained: boolean;
}

/** A finished check as a point on the timeline: what the replay's last step would give for the same posts. */
export function pointOf(t: number, posts: number, verdict: Pick<Verdict, "label" | "abstained">, evidence: Evidence[]): TimelinePoint {
  return { t, posts, misleading: misleadingProbability(features(evidence)), label: verdict.label, abstained: verdict.abstained };
}

export async function replayVerdicts(
  posts: EnginePost[],
  base: Omit<StoryContext, "posts" | "journey">,
  stepMs = 5 * 60_000,
  minPosts = 3,
): Promise<{ points: TimelinePoint[]; flagged: TimelinePoint | null }> {
  const all = posts.slice().sort((a, b) => a.t - b.t);
  const points: TimelinePoint[] = [];
  if (!all.length) return { points, flagged: null };
  const last = all[all.length - 1].t;
  for (let t = all[0].t; ; t = Math.min(t + stepMs, last)) {
    const prefix = all.filter((p) => p.t <= t);
    if (prefix.length >= minPosts) {
      const lin = buildLineage(prefix) ?? { rootId: prefix[0].post.id, edges: [] };
      const r = await verifyStory({ ...base, posts: prefix, journey: buildJourney(lin, prefix.map((p) => p.post)) });
      points.push(pointOf(t, prefix.length, r.verdict, r.evidence));
    }
    if (t >= last) break;
  }
  return { points, flagged: points.find((x) => !x.abstained && x.label !== "likely_authentic") ?? null };
}
