/**
 * What watching a feed means, wherever it runs: an empty engine that knows only the feed, each batch
 * placed into stories, and every story it touched checked again as a whole. Used by the browser
 * (workers/feed.worker.ts), the command line (scripts/watch.ts) and the eval, so all three agree.
 */
import type { ArchiveImage, FactCheckRecord } from "../agents/types";
import type { ToolClient } from "../agent/tools";
import { groupMakesClaim, riskyClaim } from "../claims/risk";
import { callOf } from "../contracts/call";
import { ingestItems, type FeatureTools, type Ingested } from "../feed/ingest";
import type { JudgeWeights } from "../judge/judge";
import { buildJourney } from "../lineage/journey";
import { centroidCosine, FEED_CLUSTER_CONFIG, type ClusterConfig } from "../narratives/cluster";
import { verifyStory, type VerificationResult } from "../router/router";
import { EchelonEngine } from "../runtime/engine";
import type { Sink } from "./loop";

/** An engine with no seed: everything it knows comes from the feed it watches. */
export function emptyEngine(cfg: ClusterConfig = FEED_CLUSTER_CONFIG): EchelonEngine {
  const now = new Date().toISOString();
  return new EchelonEngine({ simStart: now, simEnd: now, accounts: [], posts: [] }, { model: "Xenova/multilingual-e5-small", dim: 384, scale: 1, order: [], posts: {}, images: {} }, new Int8Array(0), cfg);
}

/**
 * A narrative is a story worth the agents when it has a few posts and is about something: it names
 * a place, person or body, or most of its posts make a claim that matters. Names alone are not
 * enough of a test: Hindi has no capitals to tell one by, and a phishing message names nobody.
 */
export function isStory(engine: EchelonEngine, id: string, minPosts: number): boolean {
  const st = engine.clusterer.narratives.get(id);
  if (!st || st.status === "merged") return false;
  return st.members.length >= minPosts && (st.entityCounts.size > 0 || groupMakesClaim(st.members.map((m) => m.post.text)));
}

/** Findings firm enough to flag a post nobody else has repeated yet. A crowd or an old photo is not among them. */
const FIRM = new Set(["contradiction", "known_scam", "facts_changed", "date_changed", "image_text_changed"]);

/** Too few posts for a story, but one of them makes a claim about harm, money, health or an official body, or is a picture with next to no words. */
function isEarly(engine: EchelonEngine, id: string, minPosts: number, canRead: boolean): boolean {
  const st = engine.clusterer.narratives.get(id);
  if (!st || st.status === "merged" || st.members.length >= minPosts) return false;
  return st.members.some((m) => !engine.accounts.get(m.post.authorId)?.verified && (riskyClaim(m.post.text) || (canRead && m.f.images.length > 0 && m.post.text.trim().split(/\s+/).length < 5)));
}

interface Early {
  /** Checked before they were a story, whatever came of it. */
  checked: Set<string>;
  /** Of those, the ones flagged at some point: they stay in the queue and are checked again like a story. */
  flagged: Set<string>;
}
const EARLY = new WeakMap<EchelonEngine, Early>();
const earlyOf = (engine: EchelonEngine): Early => {
  if (!EARLY.has(engine)) EARLY.set(engine, { checked: new Set(), flagged: new Set() });
  return EARLY.get(engine)!;
};

export interface Reach {
  /** Posts in a story that was checked, checked on their own with nothing firm found, and never checked. */
  inStory: number;
  alone: number;
  notChecked: number;
}

/** Where every post stands. Nothing is left out quietly: a post that was not checked is counted as that. */
export function reachOf(engine: EchelonEngine, minStory: number): Reach {
  const early = earlyOf(engine);
  const out: Reach = { inStory: 0, alone: 0, notChecked: 0 };
  for (const st of engine.clusterer.narratives.values()) {
    if (st.status === "merged") continue;
    const k = isStory(engine, st.id, minStory) || early.flagged.has(st.id) ? "inStory" : early.checked.has(st.id) && st.members.length < minStory ? "alone" : "notChecked";
    out[k] += st.members.length;
  }
  return out;
}

type OnCheck = (nid: string, t: number, r: VerificationResult) => void | Promise<void>;

/** Checks one narrative if it is a story, or early if it is risky. Reports a story always, an early check only when something firm flags it. */
async function checkOne(engine: EchelonEngine, id: string, ctx: VerifyContext, minStory: number, t: number, onCheck: OnCheck): Promise<boolean> {
  const early = earlyOf(engine);
  if (isStory(engine, id, minStory) || early.flagged.has(id)) {
    await onCheck(id, t, await verifyNarrative(engine, id, ctx));
    return true;
  }
  if (!isEarly(engine, id, minStory, Boolean(ctx.tools))) return false;
  const r = await verifyNarrative(engine, id, ctx);
  early.checked.add(id);
  const call = callOf(r.verdict.label, r.verdict.abstained);
  const firm = r.evidence.some((e) => e.status === "ok" && e.direction === "supports_false" && e.strength >= 0.5 && FIRM.has(e.signal));
  if (!firm || (call !== "fake" && call !== "misleading")) return false;
  early.flagged.add(id);
  await onCheck(id, t, r);
  return true;
}

/** How close in meaning an official post must be for a story to be checked again because of it. */
const NEAR_OFFICIAL = 0.85;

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
  opts: { minStory: number; onNotes?: (r: Ingested) => void; onCheck: OnCheck },
): Sink {
  return async (batch, now) => {
    const fresh = batch.filter((it) => !engine.clusterer.narrativeOf(it.id));
    const res = await ingestItems(engine, fresh, tools);
    for (const r of res) opts.onNotes?.(r);
    const touched = new Set(res.map((r) => engine.clusterer.resolve(r.assignment.narrativeId)));
    // An official answer often lands outside the story it answers. What it is close to is checked again now, not at the end.
    const spoken = res.filter((r) => engine.accounts.get(r.post.authorId)?.verified).map((r) => engine.clusterer.narratives.get(engine.clusterer.resolve(r.assignment.narrativeId))?.members.find((m) => m.post.id === r.post.id)?.f.embedding);
    for (const v of spoken) if (v) for (const n of engine.clusterer.narratives.values()) if (n.status !== "merged" && centroidCosine(n, v) >= NEAR_OFFICIAL) touched.add(n.id);
    for (const nid of touched) await checkOne(engine, nid, ctx, opts.minStory, now, opts.onCheck);
    return { screened: batch.map((it) => it.id) };
  };
}

/** One last check of every story as it stands, after the last merges, and of every risky post on its own: what both scripts report. */
export async function finalChecks(engine: EchelonEngine, ctx: VerifyContext, minStory: number, t: number, onCheck: OnCheck) {
  const ids: string[] = [];
  for (const id of [...engine.clusterer.narratives.keys()]) if (engine.clusterer.resolve(id) === id && (await checkOne(engine, id, ctx, minStory, t, onCheck))) ids.push(id);
  return ids;
}

export async function verifyNarrative(engine: EchelonEngine, id: string, ctx: VerifyContext): Promise<VerificationResult> {
  const st = engine.clusterer.narratives.get(id)!;
  const journey = buildJourney(engine.lineage(id)!, st.members.map((m) => m.post));
  return verifyStory({ storyId: id, posts: st.members, journey, accounts: engine.accounts, ...ctx });
}
