/**
 * What watching a feed means, wherever it runs: an empty engine that knows only the feed, each batch
 * placed into stories, and every story it touched checked again as a whole. Used by the browser
 * (workers/feed.worker.ts), the command line (scripts/watch.ts) and the eval, so all three agree.
 */
import type { ArchiveImage, FactCheckRecord } from "../agents/types";
import type { ToolClient } from "../agent/tools";
import { ingestItems, type FeatureTools, type Ingested } from "../feed/ingest";
import type { JudgeWeights } from "../judge/judge";
import { buildJourney } from "../lineage/journey";
import { FEED_CLUSTER_CONFIG, type ClusterConfig } from "../narratives/cluster";
import { verifyStory, type VerificationResult } from "../router/router";
import { EchelonEngine } from "../runtime/engine";
import type { Sink } from "./loop";

/** An engine with no seed: everything it knows comes from the feed it watches. */
export function emptyEngine(cfg: ClusterConfig = FEED_CLUSTER_CONFIG): EchelonEngine {
  const now = new Date().toISOString();
  return new EchelonEngine({ simStart: now, simEnd: now, accounts: [], posts: [] }, { model: "Xenova/multilingual-e5-small", dim: 384, scale: 1, order: [], posts: {}, images: {} }, new Int8Array(0), cfg);
}

/** A narrative is a story worth the agents when it has a few posts and names something. */
export function isStory(engine: EchelonEngine, id: string, minPosts: number): boolean {
  const st = engine.clusterer.narratives.get(id);
  if (!st || st.status === "merged") return false;
  return st.members.length >= minPosts && st.entityCounts.size > 0;
}

/** Posts by verified accounts the engine has read so far: what the contradiction check compares against. */
export function officialsOf(engine: EchelonEngine) {
  return () => {
    const out: { postId: string; handle: string; text: string; embedding: Float32Array }[] = [];
    for (const n of engine.clusterer.narratives.values())
      for (const m of n.members) {
        const a = engine.accounts.get(m.post.authorId);
        if (a?.verified && m.post.text.trim()) out.push({ postId: m.post.id, handle: a.handle, text: m.post.text, embedding: m.f.embedding });
      }
    return out;
  };
}

export interface VerifyContext {
  archive: ArchiveImage[];
  factChecks: FactCheckRecord[];
  simStart: number;
  tools?: ToolClient;
  namespace?: string;
  embed?: (t: string) => Promise<Float32Array | null>;
  officials?: ReturnType<typeof officialsOf>;
  weights?: JudgeWeights;
}

/**
 * The one way a feed is watched, for scripts/watch.ts and scripts/eval.ts alike: each batch is
 * placed into stories, and every story it touched that is big enough is checked again as a whole.
 * Items the engine already holds (a batch handed over again after a failure) are not placed twice.
 */
export function feedSink(
  engine: EchelonEngine,
  tools: FeatureTools,
  ctx: VerifyContext,
  opts: { minStory: number; onNotes?: (r: Ingested) => void; onCheck: (nid: string, t: number, r: VerificationResult) => void | Promise<void> },
): Sink {
  return async (batch, now) => {
    const fresh = batch.filter((it) => !engine.clusterer.narrativeOf(it.id));
    const res = await ingestItems(engine, fresh, tools);
    for (const r of res) opts.onNotes?.(r);
    const touched = new Set(res.map((r) => engine.clusterer.resolve(r.assignment.narrativeId)));
    for (const nid of touched) if (isStory(engine, nid, opts.minStory)) await opts.onCheck(nid, now, await verifyNarrative(engine, nid, ctx));
    return { screened: batch.map((it) => it.id) };
  };
}

/** One last check of every story as it stands, after the last merges: what both scripts report. */
export async function finalChecks(engine: EchelonEngine, ctx: VerifyContext, minStory: number, t: number, onCheck: (nid: string, t: number, r: VerificationResult) => void | Promise<void>) {
  const ids = [...engine.clusterer.narratives.keys()].filter((id) => isStory(engine, id, minStory));
  for (const nid of ids) await onCheck(nid, t, await verifyNarrative(engine, nid, ctx));
  return ids;
}

export async function verifyNarrative(engine: EchelonEngine, id: string, ctx: VerifyContext): Promise<VerificationResult> {
  const st = engine.clusterer.narratives.get(id)!;
  const journey = buildJourney(engine.lineage(id)!, st.members.map((m) => m.post));
  return verifyStory({ storyId: id, posts: st.members, journey, accounts: engine.accounts, ...ctx });
}
