/// <reference lib="webworker" />
/**
 * The Echelon engine, off the main thread. Loads the static seed data with real
 * byte-level progress, reads the whole simulated morning through online
 * clustering, verifies every story with the agents and the judge, then answers
 * questions and takes uploads.
 */
import * as Comlink from "comlink";
import type { BatchInput, BatchResult } from "./protocol";
import type { Account, Post } from "@/engine/contracts";
import type { ArchiveImage, ExifResult, FactCheckRecord, StoryContext } from "@/engine/agents/types";
import { simhash64 } from "@/engine/fingerprint";
import { buildJourney } from "@/engine/lineage/journey";
import { buildLineage } from "@/engine/lineage/tree";
import { DEFAULT_CLUSTER_CONFIG } from "@/engine/narratives/cluster";
import { EntityLinker, type GazetteerEntry } from "@/engine/narratives/entities";
import type { ImageFeature } from "@/engine/narratives/features";
import { checkVersion, citySources, indexStory, type CityCheck, type CityIndex, type CityVersionRef } from "@/engine/city/run";
import { verifyStory, type RouterEvent } from "@/engine/router/router";
import { pointOf, replayVerdicts } from "@/engine/router/timeline";
import { EchelonEngine, type FeaturesData, type SeedData } from "@/engine/runtime/engine";
import { errorLevel, imageFeatures } from "@/lib/forensics/image";
import { photoFor } from "@/engine/attack/lies";
import { runAttack, type AttackBase } from "@/engine/attack/run";
import { stampLie } from "@/lib/attackPhoto";
import { embed, embedCached, embedLoaded } from "./embed";
import type {
  Analysis,
  EngineApi,
  LoadProgress,
  StoryDetail,
  StoryTimeline,
  StorySummary,
  UploadInput,
  UploadResult,
  UploadStage,
  VerificationRecord,
} from "./protocol";
// Feature-tab layers: read-only wrappers over the engine.
import { deniesClaim } from "@/engine/claims/denial";
import { readStance } from "@/engine/claims/stance";
import { relevantChecks, type LiveFactCheck } from "@/engine/claims/live";
import type { FactCheckSearch } from "@/app/api/factcheck/route";
import { borrowMeaning, groupMarkers, briefingStory, buildBriefing, findWatched, headlineOf, forwarderPath, forwarderStory, hindiFromStory, matchToStory, type BorrowedMeaning, type BriefingStory } from "@/engine/hooks";
import type { EnginePost } from "@/engine/narratives/features";
import { RELAY_GROUPS } from "@/simulator/groups";
import type { CoverageView, MatchInput, MatchReply, Pulse, WatchedAnswer } from "./protocol";
import { feedItemFromPost } from "@/engine/feed/ingest";
import { WatchLoop, summarizeCoverage } from "@/engine/watch/loop";
import { replaySource } from "@/engine/watch/sources";

let engine: EchelonEngine | null = null;
let archive: ArchiveImage[] = [];
let factChecks: FactCheckRecord[] = [];
let linker: EntityLinker | null = null;
/** Words of place, organisation and event names, which do not count as claim words when borrowing meaning offline. */
let nameWords = new Set<string>();
let seedPosts: EnginePost[] | null = null;
let simStart = 0;
let simEnd = 0;
let dim = 384;
const details = new Map<string, StoryDetail>();
const records = new Map<string, VerificationRecord>();
const summaries = new Map<string, StorySummary>();
/** Upload bytes by their object URL, so forensics can read them again. */
const uploadBlobs = new Map<string, Blob>();
/** When each narrative became active, from the engine's own events. */
const promotedAt = new Map<string, number>();
const timelines = new Map<string, StoryTimeline>();
const elaCache = new Map<string, ReturnType<typeof errorLevel>>();
let uploads = 0;
/** The watch loop that reads the feed; for the seed, a replay of the simulated morning on its clock. */
let watch: WatchLoop | null = null;
const WATCH_STEP = 10 * 60_000;
/** Stories whose time to flag has been measured (their checks replayed), out of the stories verified at boot. */
const flagMeasured = new Set<string>();
let bootStories: string[] = [];
let drops = 0;

/** A story names a place or organisation and has enough posts to have a shape. */
const MIN_STORY_POSTS = 8;

async function fetchBytes(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  return res.arrayBuffer();
}

const fmtKB = (n: number) => `${Math.round(n / 1024).toLocaleString("en-IN")} KB`;
const yieldToEvents = () => new Promise((r) => setTimeout(r, 0));

function detail(id: string, fresh = false): StoryDetail | null {
  const hit = details.get(id);
  if (hit && !fresh) return hit;
  if (!engine) return null;
  const n = engine.narrative(id);
  if (!n?.lineage) return null;
  const want = new Set(n.memberIds);
  const posts = engine.posts.filter((p) => want.has(p.id));
  const d: StoryDetail = { id: n.id, journey: buildJourney(n.lineage, posts), posts, lineage: n.lineage };
  details.set(id, d);
  return d;
}

/** Which post the story is headlined with, from the evidence of its last full check. */
function headOf(id: string) {
  const d = detail(id)!;
  const r = records.get(id)?.result;
  return headlineOf(d.journey, d.posts, r?.verdict ?? null, r?.evidence ?? []);
}

function summarize(id: string, fromUpload = false): StorySummary {
  const d = detail(id)!;
  const j = d.journey;
  const root = d.posts.find((p) => p.id === j.rootPostId)!;
  const v = records.get(id)?.result.verdict;
  const headId = headOf(id).postId;
  const head = d.posts.find((p) => p.id === headId) ?? root;
  return {
    id,
    claim: head.text || "Image without a caption",
    claimLang: head.lang,
    claimPostId: head.id,
    origin: head.id === root.id ? null : { text: root.text, lang: root.lang },
    posts: j.posts,
    accounts: j.accounts,
    platforms: j.platformFirst.map((x) => x.platform),
    langs: j.langs,
    firstT: j.firstT,
    lastT: j.lastT,
    versions: j.versions,
    hasMedia: d.posts.some((p) => p.media.length > 0),
    verdict: v ? { label: v.label, probability: v.probability, abstained: v.abstained } : null,
    hasUpload: d.posts.some((p) => p.fromJudge),
    fromUpload,
  };
}

/** A known feed post making the same claim, whose meaning an upload can use when the model cannot run (see engine/hooks/borrow.ts). */
function borrowFor(text: string): BorrowedMeaning | null {
  if (!engine || !linker || !text.trim()) return null;
  seedPosts ??= engine.enginePostsOf(engine.posts.filter((p) => !p.fromJudge).map((p) => p.id));
  return borrowMeaning({ text, simhash: simhash64(text), entities: linker.link(text) }, seedPosts, { nameWords });
}
const quote = (t: string) => `“${t.length > 70 ? `${t.slice(0, 70).trimEnd()}…` : t}”`;

/** The feed's pictures, all asked for at once while the posts are read: checking them used to wait for one after another. */
const warmed = new Map<string, Promise<Blob>>();

async function blobOf(src: string): Promise<Blob> {
  const own = uploadBlobs.get(src) ?? (await warmed.get(src)?.catch(() => null));
  if (own) return own;
  const res = await fetch(src);
  if (!res.ok) throw new Error(`image unavailable (${res.status})`);
  return res.blob();
}

async function readExif(post: Post): Promise<ExifResult | null> {
  const m = post.media[0];
  // Keyframes are re-encoded by the browser, so they carry no camera metadata to read.
  const blob = m?.type === "image" ? uploadBlobs.get(m.src) : undefined;
  if (!blob) return null;
  const exifr = (await import("exifr")).default;
  const x = (await exifr.parse(blob, ["Make", "Model", "Software", "DateTimeOriginal"]).catch(() => null)) as Record<string, unknown> | null;
  if (!x) return { present: false };
  const camera = [x.Make, x.Model].filter(Boolean).join(" ") || undefined;
  return {
    present: true,
    camera,
    software: typeof x.Software === "string" ? x.Software : undefined,
    taken: x.DateTimeOriginal instanceof Date ? x.DateTimeOriginal.toISOString() : undefined,
  };
}

/** The last attack's picture, fingerprinted: it is checked twice, at launch and once the attack has grown. */
let attackPicture: { key: string; picture: NonNullable<AttackBase["picture"]> } | null = null;

function elaOf(src: string) {
  let hit = elaCache.get(src);
  if (!hit) {
    hit = blobOf(src).then((b) => errorLevel(b));
    elaCache.set(src, hit);
    hit.catch(() => elaCache.delete(src));
  }
  return hit;
}

function context(id: string): StoryContext {
  const d = detail(id)!;
  return {
    storyId: id,
    posts: engine!.enginePostsOf(d.posts.map((p) => p.id)),
    journey: d.journey,
    accounts: engine!.accounts,
    simStart,
    archive,
    factChecks,
    ela: elaOf,
    exif: readExif,
  };
}

async function verify(id: string, cause: VerificationRecord["cause"], onEvent: (e: RouterEvent) => void = () => {}, live?: StoryContext["live"]): Promise<VerificationRecord> {
  const events: RouterEvent[] = [];
  const result = await verifyStory({ ...context(id), live }, (e) => {
    events.push(e);
    onEvent(e);
  });
  const rec: VerificationRecord = { storyId: id, result, events, ranAt: Date.now(), cause };
  records.set(id, rec);
  return rec;
}

/** Verify one new version: the upload alone, with its parent in the journey so the change is visible. */
async function verifyBranch(storyId: string, postId: string, onEvent: (e: RouterEvent) => void, live?: StoryContext["live"], stance?: StoryContext["stance"]): Promise<VerificationRecord> {
  const lin = engine!.lineage(storyId)!;
  const parentId = lin.edges.find((e) => e.childId === postId)?.parentId;
  const both = engine!.enginePostsOf(parentId ? [parentId, postId] : [postId]);
  const journey = buildJourney(buildLineage(both) ?? { rootId: both[0].post.id, edges: [] }, both.map((p) => p.post));
  const ctx: StoryContext = { ...context(storyId), posts: both.filter((p) => p.post.id === postId), journey, live, stance };
  const events: RouterEvent[] = [];
  const result = await verifyStory(ctx, (e) => {
    events.push(e);
    onEvent(e);
  });
  return { storyId, result, events, ranAt: Date.now(), cause: "upload_branch", branchPostId: postId };
}

/**
 * Published fact-checks about an upload's text, from fact-checkers worldwide (our /api/factcheck,
 * which searches Google's Fact Check Tools). Only the text goes out. Each record's claim is read
 * by the same meaning model as the post, when it is loaded, to decide whether it is the same claim.
 */
async function liveSearch(postId: string, text: string, embedding: Float32Array | null, onStage: (s: UploadStage) => void): Promise<NonNullable<StoryContext["live"]>> {
  const none = (status: "unavailable" | "failed", note: string) => ({ status, postId, searched: 0, matches: [], note });
  if (!text.trim()) return none("unavailable", "There was no text to search fact-checks for.");
  onStage({ stage: "verify", line: "Searching fact-checkers worldwide" });
  let r: FactCheckSearch;
  try {
    const res = await fetch(new URL("/api/factcheck", self.location.origin), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return none("failed", `The fact-check search answered ${res.status}.`);
    r = (await res.json()) as FactCheckSearch;
  } catch (e) {
    return none("failed", `The fact-check search could not be reached (${(e as Error).message}).`);
  }
  if (!r.available) return none("unavailable", r.note ?? "Live fact-check search is not set up on this server.");
  if (r.note && !r.matches.length) return none("failed", r.note);
  const records: (LiveFactCheck & { embedding: Float32Array | null })[] = [];
  for (const m of r.matches) {
    let e: Float32Array | null = null;
    if (embedding)
      try {
        e = await embed(m.claim, () => {});
      } catch {
        /* Without the model, the words decide. */
      }
    records.push({ ...m, embedding: e });
  }
  return { status: "ok", postId, searched: r.matches.length, matches: relevantChecks({ text, embedding }, records, nameWords), note: null };
}

/** Spotted: earliest activation among the narratives that make up this story (merges included). */
function spottedAt(id: string): number | null {
  let at: number | null = null;
  for (const [nid, t] of promotedAt) if (engine!.clusterer.resolve(nid) === id && (at === null || t < at)) at = t;
  return at;
}

/** Replays a story's checks through the morning: when it was spotted and first flagged. */
async function timelineOf(id: string): Promise<StoryTimeline | null> {
  if (!engine) return null;
  const d = detail(id);
  if (!d) return null;
  const all = engine.enginePostsOf(d.posts.map((p) => p.id)).sort((a, b) => a.t - b.t);
  const spottedT = spottedAt(id);
  const STEP = 5 * 60_000;
  const { points, flagged } = await replayVerdicts(all, context(id), STEP);
  const tl: StoryTimeline = { spottedT, flaggedT: flagged?.t ?? null, flaggedLabel: flagged?.label ?? null, points, stepMs: STEP };
  timelines.set(id, tl);
  // The first check that flagged it is the story's time to flag, for coverage. Seed stories only: uploads land after the morning.
  if (bootStories.includes(id) && !flagMeasured.has(id)) {
    flagMeasured.add(id);
    if (flagged && watch) watch.recordFlag({ storyId: id, firstPostT: all[0].t, flaggedT: flagged.t, reportedT: null, label: flagged.label });
  }
  return tl;
}
const timelineRuns = new Map<string, Promise<StoryTimeline | null>>();

/** After boot, measure every story's time to flag in the background, one at a time, for coverage. */
async function measureFlags(gen: number) {
  for (const id of bootStories) {
    if (gen !== bootGen) return;
    await api.timeline(id);
    await yieldToEvents();
  }
}
let bootGen = 0;

const isHindi = (t: string) => /[ऀ-ॿ]/.test(t);

/* ── City mode ── seed posts only: your uploads never enter the simulated morning. */
interface CityState {
  index: CityIndex;
  versions: Map<string, CityVersionRef>;
  stories: Map<string, EnginePost[]>;
  officials: EnginePost[];
  checks: Map<string, CityCheck>;
}
let city: CityState | null = null;

function cityState(): CityState {
  if (city) return city;
  const seeded = engine!.posts.filter((p) => !p.fromJudge);
  const state: CityState = {
    index: { stories: [], versionOf: {} },
    versions: new Map(),
    stories: new Map(),
    officials: engine!.enginePostsOf(seeded.filter((p) => engine!.accounts.get(p.authorId)?.verified).map((p) => p.id)),
    checks: new Map(),
  };
  for (const id of bootStories) {
    const ids = detail(id)?.posts.filter((p) => !p.fromJudge).map((p) => p.id) ?? [];
    if (ids.length < MIN_STORY_POSTS) continue;
    const posts = engine!.enginePostsOf(ids);
    const { story, versionOf } = indexStory(id, posts);
    state.index.stories.push(story);
    Object.assign(state.index.versionOf, versionOf);
    state.stories.set(id, posts);
    for (const v of story.versions) state.versions.set(v.id, v);
  }
  city = state;
  return state;
}

async function cityCheckOf(versionId: string, at: number): Promise<CityCheck | null> {
  const state = cityState();
  const version = state.versions.get(versionId);
  if (!version) return null;
  const key = `${versionId}@${at}`;
  const hit = state.checks.get(key);
  if (hit) return hit;
  const parentRef = version.from ? state.versions.get(version.from) : undefined;
  const parent = parentRef ? await cityCheckOf(parentRef.id, Math.min(at, parentRef.due)) : null;
  const check = await checkVersion(
    { version, story: state.stories.get(version.storyId)!, versionOf: state.index.versionOf, officials: state.officials, at, parent },
    { accounts: engine!.accounts, simStart, archive, ela: context(version.storyId).ela },
  );
  state.checks.set(key, check);
  return check;
}

const api: EngineApi = {
  async analyse(onProgress: (p: LoadProgress) => void): Promise<Analysis> {
    const files = [
      { key: "seed", url: "/data/seed.json", label: "posts" },
      { key: "features", url: "/data/features.json", label: "fingerprints" },
      { key: "embeddings", url: "/data/embeddings.bin", label: "meaning vectors" },
      { key: "manifest", url: "/data/media-manifest.json", label: "media list" },
      { key: "archive", url: "/data/hash-index.json", label: "photo archive" },
      { key: "factchecks", url: "/data/factchecks.json", label: "fact-checks" },
      { key: "gazetteer", url: "/data/gazetteer.json", label: "place names" },
    ] as const;
    const bufs: Record<string, ArrayBuffer> = {};
    onProgress({ progress: 0.02, line: "Starting the engine" });
    await Promise.all(
      files.map(async (f) => {
        bufs[f.key] = await fetchBytes(f.url);
        onProgress({
          progress: 0.03 + (0.3 * Object.keys(bufs).length) / files.length,
          line: `Loaded ${f.label} (${fmtKB(bufs[f.key].byteLength)})`,
        });
      }),
    );
    const dec = new TextDecoder();
    const json = (k: string) => JSON.parse(dec.decode(bufs[k]));
    const seed: SeedData = json("seed");
    const features: FeaturesData = json("features");
    const manifest: Record<string, { src: string; poster?: string; placeholder?: boolean }> = json("manifest");
    archive = json("archive");
    for (const m of seed.posts.flatMap((p) => p.media)) {
      const src = m.type === "video" ? m.poster : m.type === "image" ? m.src : undefined;
      if (!src || warmed.has(src)) continue;
      const p = fetch(src).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`image unavailable (${r.status})`))));
      p.catch(() => warmed.delete(src));
      warmed.set(src, p);
    }
    factChecks = json("factchecks").records;
    linker = new EntityLinker(json("gazetteer") as GazetteerEntry[]);
    nameWords = new Set((json("gazetteer") as GazetteerEntry[]).filter((g) => g.kind !== "topic").flatMap((g) => g.forms.flatMap((f) => f.toLowerCase().split(/\s+/))));
    dim = features.dim;
    engine = new EchelonEngine(seed, features, new Int8Array(bufs.embeddings));
    city = null;
    details.clear();
    records.clear();
    summaries.clear();
    promotedAt.clear();
    timelines.clear();

    // The watch loop reads the morning as a feed, ten simulated minutes per read, so every post is
    // read once, in time order, and counted; progress is real and the worker stays responsive.
    simStart = Date.parse(seed.simStart);
    simEnd = Date.parse(seed.simEnd);
    flagMeasured.clear();
    drops = 0;
    const accountOf = new Map(seed.accounts.map((a) => [a.id, a]));
    const eng = engine;
    watch = new WatchLoop(
      replaySource("seed", seed.posts.map((p) => feedItemFromPost(p, accountOf.get(p.authorId))), { start: simStart, stepMs: WATCH_STEP, end: simEnd }),
      (items, now) => {
        for (const ev of eng.advanceTo(now)) if (ev.type === "promoted") promotedAt.set(ev.narrativeId, ev.t);
        return { screened: items.map((i) => i.id) };
      },
      { maxPerRead: Number.MAX_SAFE_INTEGER },
    );
    for (;;) {
      const r = await watch.tick();
      onProgress({
        progress: 0.34 + (0.4 * engine.ingestedCount) / engine.posts.length,
        line: `Reading posts: ${engine.ingestedCount.toLocaleString("en-IN")} of ${engine.posts.length.toLocaleString("en-IN")}`,
      });
      await yieldToEvents();
      if (r.done) break;
    }
    engine.runAll();

    const ids: string[] = [];
    let chatterClusters = 0;
    let chatterPosts = 0;
    let clustered = 0;
    for (const s of engine.narratives()) {
      clustered += s.size;
      if (s.entities.length === 0 || s.size < MIN_STORY_POSTS) {
        chatterClusters++;
        chatterPosts += s.size;
      } else ids.push(s.id);
    }

    // Every story goes through the agents and the judge once, here.
    const t0 = performance.now();
    for (let i = 0; i < ids.length; i++) {
      onProgress({ progress: 0.75 + (0.24 * i) / ids.length, line: `Verifying stories: ${i + 1} of ${ids.length}` });
      await verify(ids[i], "boot");
      summaries.set(ids[i], summarize(ids[i]));
    }
    const ms = Math.round(performance.now() - t0);
    for (const id of ids) watch.markDeepChecked(detail(id)!.posts.map((p) => p.id));
    bootStories = ids;

    const stories = ids.map((id) => summaries.get(id)!);
    // Ranked by reach: posts, then platforms.
    stories.sort((a, b) => b.posts - a.posts || b.platforms.length - a.platforms.length);
    onProgress({ progress: 1, line: `Verified ${stories.length} stories` });

    const gen = ++bootGen;
    setTimeout(() => void measureFlags(gen), 0);
    return {
      simStart,
      simEnd,
      totalPosts: seed.posts.length,
      stories,
      chatter: { clusters: chatterClusters, posts: chatterPosts },
      unclustered: seed.posts.length - clustered,
      accounts: seed.accounts,
      placeholderSrcs: Object.values(manifest)
        .filter((m) => m.placeholder)
        .flatMap((m) => [m.src, m.poster].filter((x): x is string => Boolean(x))),
      model: features.model,
      verification: { stories: stories.length, ms, factChecks: factChecks.length, archive: archive.length },
      archive: archive.map(({ id, src, year, outlet, caption }) => ({ id, src, year, outlet, caption })),
      factChecks: factChecks.map(({ id, lang, claim, rating, summary, outlet, published }) => ({ id, lang, claim, rating, summary, outlet, published })),
    };
  },

  story(id: string) {
    return detail(id);
  },

  verification(id: string) {
    return records.get(id) ?? null;
  },

  timeline(id: string) {
    const hit = timelines.get(id);
    if (hit) return Promise.resolve(hit);
    // One replay per story at a time, whether the page or the background measurement asked first.
    let p = timelineRuns.get(id);
    if (!p) {
      p = timelineOf(id).finally(() => timelineRuns.delete(id));
      timelineRuns.set(id, p);
    }
    return p;
  },

  async upload(input: UploadInput, onStage: (s: UploadStage) => void): Promise<UploadResult> {
    if (!engine || !linker) throw new Error("The engine is not ready yet");
    const text = input.text.trim().slice(0, 2000);
    const n = ++uploads;
    drops++;
    const media: Post["media"] = [];
    const images: ImageFeature[] = [];

    if (input.image) {
      onStage({ stage: "fingerprint", line: "Fingerprinting the image" });
      uploadBlobs.set(input.image.src, input.image.blob);
      const f = await imageFeatures(input.image.blob, `${input.id}-m`);
      images.push(f);
      media.push({ id: f.mediaId, type: "image", src: input.image.src, sha256: f.sha256, width: f.width, height: f.height, alt: input.image.name });
    }

    if (input.video) {
      const v = input.video;
      onStage({ stage: "fingerprint", line: `Fingerprinting ${v.frames.length} keyframes` });
      uploadBlobs.set(v.src, v.frames[0]);
      const mediaId = `${input.id}-m`;
      const first = await imageFeatures(v.frames[0], mediaId);
      images.push(first);
      for (const frame of v.frames.slice(1)) images.push(await imageFeatures(frame, mediaId));
      media.push({ id: mediaId, type: "video", src: v.src, poster: v.src, sha256: first.sha256, width: first.width, height: first.height, alt: v.name, duration: v.duration, transcript: v.transcript, transcriptNote: v.transcriptNote });
    }
    // Speech counts towards meaning and place names, as it would for a viewer.
    const heard = input.video?.transcript ? `${text}
${input.video.transcript}`.trim() : text;

    // Meaning: the same model the seed was embedded with, so the spaces match.
    let embedding: Float32Array | null = input.embedding ?? null;
    let embedNote: string | null = null;
    // Text the feed already holds word for word has its meaning on file: no model needed.
    const borrowed = !embedding && heard ? borrowFor(heard) : null;
    if (!embedding && borrowed?.kind === "exact") {
      embedding = borrowed.from.f.embedding;
      embedNote = "Your text matches a post the feed already holds, so its meaning came from that post; the meaning model was not needed.";
    }
    if (!embedding && heard) {
      onStage({ stage: "model", line: "Loading the meaning model", progress: 0 });
      try {
        embedding = await embed(heard, (p) =>
          onStage({
            stage: "model",
            line: p.totalMB ? `Downloading the meaning model, once: ${p.loadedMB.toFixed(0)} of ${p.totalMB.toFixed(0)} MB` : "Loading the meaning model",
            progress: p.progress,
          }),
        );
        onStage({ stage: "embed", line: "Read the meaning of your text" });
      } catch (e) {
        // Offline: borrow the meaning of a feed post that clearly makes the same claim, and say so.
        if (borrowed) {
          embedding = borrowed.from.f.embedding;
          embedNote = `The meaning model could not load (${(e as Error).message}), so Echelon used the meaning of a post that makes the same claim: ${quote(borrowed.from.post.text)}.`;
        } else embedNote = `The meaning model could not load (${(e as Error).message}), so only fingerprints and place names were compared.`;
      }
    }
    if (!heard) embedNote = `No text${input.video ? " or speech" : ""} to compare by meaning; matched by ${input.video ? "keyframe" : "image"} fingerprints only.`;

    const post: Post = {
      id: input.id,
      platform: input.platform,
      authorId: "you",
      // Uploads land after the simulated morning, in the order they were made.
      createdAt: new Date(simEnd + n * 60_000).toISOString(),
      text,
      lang: isHindi(text) ? "hi" : "en",
      media,
      parentId: null,
      relation: "none",
      forwardCount: 0,
      fromJudge: true,
    };

    onStage({ stage: "cluster", line: "Comparing with every story" });
    const pf = { postId: post.id, embedding: embedding ?? new Float32Array(dim), simhash: simhash64(text), images, entities: linker.link(heard) };
    // Closest story before this post changes anything, for the explanation.
    let closest: UploadResult["closest"] = null;
    for (const s of summaries.values()) {
      const st = engine.clusterer.narratives.get(engine.clusterer.resolve(s.id));
      if (!st) continue;
      const sc = engine.clusterer.score({ post, f: pf, t: Date.parse(post.createdAt) }, st).total;
      if (!closest || sc > closest.score) closest = { storyId: s.id, claim: s.claim, score: sc };
    }
    const { assignment } = engine.ingestExternal(post, pf);
    const storyId = engine.clusterer.resolve(assignment.narrativeId);
    const d = detail(storyId, true)!;
    timelines.delete(storyId);
    const step = d.journey.steps.find((s) => s.postIds.includes(post.id));
    const change = assignment.kind === "joined" && step?.firstPostId === post.id && step.via.kind === "change" ? step.via.labels : null;

    // A strong match that changes nothing inherits the verdict; a new version is re-verified.
    const prior = records.get(storyId);
    let outcome: UploadResult["outcome"];
    let rec: VerificationRecord;
    // A post that disputes or questions the story says something different even in the same words, so it never inherits.
    // Read against the post it joined: "no poison was found" denies the fake without ever saying "fake".
    const parentId = d.lineage.edges.find((e) => e.childId === post.id)?.parentId;
    const denial = deniesClaim(heard || text, d.posts.find((p) => p.id === parentId)?.text ?? "");
    const stance = denial ? ({ stance: "refutes", cue: denial } as const) : readStance(heard || text);
    if (prior && !change && stance.stance === "repeats") {
      outcome = "inherited";
      rec = { ...prior, inheritedBy: [...(prior.inheritedBy ?? []), post.id] };
      records.set(storyId, rec);
    } else {
      const onEvent = (event: RouterEvent) => onStage({ stage: "agent", event });
      if (prior) {
        // A new version is checked on its own: its parent shows what changed but lends it no credibility.
        onStage({ stage: "verify", line: stance.stance === "refutes" ? `Your upload disputes the story ("${stance.cue}"), so the agents check it on its own` : stance.stance === "discusses" ? "Your upload asks about the story, so the agents check it on its own" : "Your upload changes the story, so the agents check your version on its own" });
        rec = await verifyBranch(storyId, post.id, onEvent, await liveSearch(post.id, heard, embedding, onStage), denial ? stance : undefined);
        outcome = "reverified";
      } else {
        const live = await liveSearch(post.id, heard, embedding, onStage);
        onStage({ stage: "verify", line: "Verifying your upload" });
        rec = await verify(storyId, "upload_new", onEvent, live);
        outcome = "verified";
      }
    }
    // A story not in the list before (new, or grown from everyday chatter) surfaces through the upload.
    const fromUpload = summaries.get(storyId)?.fromUpload ?? true;
    const story = summarize(storyId, fromUpload);
    summaries.set(storyId, story);

    return {
      post,
      embedding,
      embedNote,
      storyId,
      kind: assignment.kind,
      score: assignment.score,
      parts: assignment.parts,
      closest: assignment.kind === "created" ? closest : null,
      joinThreshold: DEFAULT_CLUSTER_CONFIG.joinThreshold,
      outcome,
      change,
      story,
      verification: rec,
    };
  },

  async uploadBatch(input: BatchInput, onStage: (s: UploadStage) => void): Promise<BatchResult> {
    if (!engine || !linker) throw new Error("The engine is not ready yet");
    const rows = input.rows.slice().sort((a, b) => a.t - b.t);
    if (!rows.length) throw new Error("The batch has no posts");
    // The batch keeps its own timing, shifted to land just after the simulated morning (and after earlier
    // uploads), so bursts, gaps and hops between apps are measured exactly as they happened.
    const offset = simEnd + (uploads + 1) * 60_000 - rows[0].t;
    uploads += Math.ceil((rows[rows.length - 1].t - rows[0].t) / 60_000) + 2;
    const before = new Set(summaries.keys());
    drops += rows.length;

    // One account per handle. Its creation date moves by the same shift, so its age when posting is kept.
    const accounts = new Map<string, Account>();
    const authorOf = new Map<string, string>();
    for (const r of rows) {
      const key = r.account.toLowerCase();
      if (authorOf.has(key)) continue;
      const id = `${input.id}-a${authorOf.size + 1}`;
      authorOf.set(key, id);
      if (r.accountCreated === null) continue;
      const acct: Account = {
        id,
        platform: r.platform,
        handle: r.account,
        displayName: r.account,
        createdAt: new Date(Math.min(r.accountCreated, r.t) + offset).toISOString(),
        followers: r.followers ?? 0,
        postsTotal: 0,
        verified: r.verified,
        bio: "",
      };
      accounts.set(id, acct);
      engine.accounts.set(id, acct);
    }

    // Meaning for every row, as for a single upload: on file, from the model, or borrowed offline from a feed post making the same claim.
    let modelFailed: string | null = null;
    const embeddings: (Float32Array | null)[] = [];
    for (const [i, r] of rows.entries()) {
      onStage({ stage: "embed", line: `Reading post ${i + 1} of ${rows.length}` });
      const text = r.text.trim().slice(0, 2000);
      const cached = input.embeddings?.[input.rows.indexOf(r)];
      let embedding: Float32Array | null = cached ? Float32Array.from(cached) : null;
      const borrowed = !embedding ? borrowFor(text) : null;
      if (!embedding && borrowed?.kind === "exact") embedding = borrowed.from.f.embedding;
      if (!embedding && !modelFailed) {
        try {
          embedding = await embed(text, (p) =>
            onStage({ stage: "model", line: p.totalMB ? `Downloading the meaning model, once: ${p.loadedMB.toFixed(0)} of ${p.totalMB.toFixed(0)} MB` : "Loading the meaning model", progress: p.progress }),
          );
        } catch (e) {
          modelFailed = (e as Error).message;
        }
      }
      if (!embedding && borrowed) embedding = borrowed.from.f.embedding;
      embeddings.push(embedding);
    }
    // Rows still without meaning (model offline, claim not in the feed): rows that clearly restate each other
    // (same rule as borrowing) share one group marker, a fixed random direction that matches nothing else, so
    // they cluster together instead of each starting a story of its own. It is a grouping, not a meaning.
    const bare = rows.map((r, i) => i).filter((i) => !embeddings[i]);
    // Real meaning vectors only (group markers are not meanings), for comparing with fact-checks.
    const real = embeddings.slice();
    const noMeaning = bare.length;
    if (bare.length) {
      const markers = groupMarkers(bare.map((i) => rows[i].text), linker, nameWords, dim);
      bare.forEach((i, k) => (embeddings[i] = markers[k]));
    }

    const posts: Post[] = [];
    const landed: string[] = [];
    for (const [i, r] of rows.entries()) {
      onStage({ stage: "cluster", line: `Placing post ${i + 1} of ${rows.length}` });
      const text = r.text.trim().slice(0, 2000);
      const post: Post = {
        id: `${input.id}-${i + 1}`,
        platform: r.platform,
        authorId: authorOf.get(r.account.toLowerCase())!,
        createdAt: new Date(r.t + offset).toISOString(),
        text,
        lang: isHindi(text) ? "hi" : "en",
        media: [],
        parentId: null,
        relation: r.relation,
        forwardCount: 0,
        fromJudge: true,
      };
      const pf = { postId: post.id, embedding: embeddings[i]!, simhash: simhash64(text), images: [], entities: linker.link(text) };
      const { assignment } = engine.ingestExternal(post, pf);
      landed.push(assignment.narrativeId);
      posts.push(post);
    }

    // Every story the batch touched is checked again as a whole, so coordination is measured across all its posts.
    const counts = new Map<string, number>();
    for (const nid of landed) {
      const id = engine.clusterer.resolve(nid);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const stories: BatchResult["stories"] = [];
    for (const [storyId, count] of [...counts].sort((a, b) => b[1] - a[1])) {
      detail(storyId, true);
      timelines.delete(storyId);
      onStage({ stage: "verify", line: `Checking ${counts.size > 1 ? `story ${stories.length + 1} of ${counts.size}` : "the story"} with your ${count} ${count === 1 ? "post" : "posts"}` });
      const created = !before.has(storyId);
      // A story the batch started is new to Echelon: look its claim up with fact-checkers too.
      const first = created ? posts.find((p) => engine!.clusterer.resolve(landed[posts.indexOf(p)]) === storyId) : undefined;
      const live = first ? await liveSearch(first.id, first.text, real[posts.indexOf(first)] ?? null, onStage) : undefined;
      const rec = await verify(storyId, "upload_batch", (event) => onStage({ stage: "agent", event }), live);
      const story = summarize(storyId, summaries.get(storyId)?.fromUpload ?? true);
      summaries.set(storyId, story);
      stories.push({ storyId, count, created, story, verification: rec });
    }
    if (modelFailed && noMeaning) onStage({ stage: "embed", line: `The meaning model could not load (${modelFailed}); ${noMeaning} of ${rows.length} posts were grouped by wording and names only` });
    // Group markers are not meanings: only real or borrowed vectors are kept for the next visit.
    return { posts, accounts: [...accounts.values()], embeddings: embeddings.map((e, i) => (bare.includes(i) ? null : e)), noMeaning, stories };
  },

  cityFeed() {
    if (!engine) return null;
    const posts = engine.posts.filter((p) => !p.fromJudge).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    return { posts, index: cityState().index, sources: citySources(engine.accounts.values(), simStart), simStart, simEnd };
  },

  cityCheck: (versionId, at) => cityCheckOf(versionId, at),

  async attack(input) {
    if (!engine || !linker) throw new Error("The engine is not ready yet");
    const names = linker;
    // What each text means: from a feed post making the same claim, or from the model when this browser already has it. It is never downloaded for this.
    const meanings = new Map<string, Float32Array | null>();
    for (const text of [input.lie, input.hindi]) {
      if (!text) continue;
      let v = borrowFor(text)?.from.f.embedding ?? null;
      if (!v && (await embedCached())) v = await Promise.race([embed(text, () => {}).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 8000))]);
      meanings.set(text, v);
    }

    let picture: AttackBase["picture"] = null;
    const key = input.pic === "none" ? "" : `${input.pic}|${input.pic === "edited" ? input.lie : photoFor(input.lie, input.pic)}`;
    if (attackPicture?.key === key) picture = attackPicture.picture;
    else if (input.pic !== "none") {
      let src = photoFor(input.lie, input.pic);
      let blob = await blobOf(src);
      if (input.pic === "edited") {
        const bmp = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(bmp.width, bmp.height);
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(bmp, 0, 0);
        bmp.close();
        stampLie(ctx, canvas.width, canvas.height, input.lie);
        blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.8 });
        src = "attack:edited";
        uploadBlobs.set(src, blob);
        elaCache.delete(src);
      }
      const feature = await imageFeatures(blob, "attack-picture");
      picture = { media: { id: feature.mediaId, type: "image", src, sha256: feature.sha256, width: feature.width, height: feature.height }, feature };
      attackPicture = { key, picture };
    }

    const seeded = engine.enginePostsOf(engine.posts.filter((p) => !p.fromJudge).map((p) => p.id)).sort((a, b) => a.t - b.t);
    return runAttack(input, {
      accounts: engine.accounts,
      simStart,
      archive,
      factChecks,
      ela: elaOf,
      start: simEnd + 60_000,
      officials: cityState().officials,
      pictured: seeded.filter((p) => p.f.images.length > 0),
      picture,
      link: (t) => names.link(t),
      meaning: (t) => meanings.get(t) ?? null,
      dim,
    });
  },

  coverage(): CoverageView | null {
    if (!watch || !engine) return null;
    const counts = watch.coverage();
    const claimOf = (id: string) => summaries.get(id)?.claim ?? "";
    return {
      source: "A replay of the simulated morning on Chirp, Relay and Reel, read as a live feed",
      stepMinutes: WATCH_STEP / 60_000,
      reads: counts.ticks,
      counts,
      summary: summarizeCoverage(counts),
      flagProgress: { measured: flagMeasured.size, total: bootStories.length },
      flags: counts.flags.map((f) => ({ ...f, claim: claimOf(f.storyId) })).sort((a, b) => a.flaggedT - b.flaggedT),
      drops,
      hasReportTimes: false,
    };
  },

  async lookup(input: string, useModel = false): Promise<WatchedAnswer | null> {
    if (!engine || !linker) return null;
    const text = input.trim().slice(0, 2000);
    if (!text) return null;
    const borrowed = borrowFor(text);
    let embedding: Float32Array | null = borrowed?.from.f.embedding ?? null;
    let meaning: WatchedAnswer["meaning"] = borrowed ? (borrowed.kind === "exact" ? "exact" : "borrowed") : "none";
    // The model reads it when it is already here, or when the person asked for the download.
    if (!embedding && (useModel || embedLoaded())) {
      embedding = await (useModel ? embed(text, () => {}) : embed(text, () => {}).catch(() => null));
      if (embedding) meaning = "model";
    }
    const t = simEnd + 60_000;
    const post: Post = { id: "lookup", platform: "relay", authorId: "you", createdAt: new Date(t).toISOString(), text, lang: isHindi(text) ? "hi" : "en", media: [], parentId: null, relation: "none", forwardCount: 0, fromJudge: true };
    const ep: EnginePost = { post, t, f: { postId: post.id, embedding: embedding ?? new Float32Array(dim), simhash: simhash64(text), images: [], entities: linker.link(text) } };
    // Your own earlier uploads are not a source to check a claim against.
    const watched = [...summaries.values()].filter((s) => !s.fromUpload);
    const stories = watched.flatMap((s) => {
      const state = engine!.clusterer.narratives.get(engine!.clusterer.resolve(s.id));
      return state ? [{ id: s.id, state, journey: detail(s.id)!.journey, misleadingVersions: headOf(s.id).misleadingVersions }] : [];
    });
    const m = findWatched(engine.clusterer, ep, stories, { borrowed, hasEmbedding: !!embedding });
    if (m) {
      const s = summaries.get(m.storyId)!;
      const matchedText = engine.posts.find((p) => p.id === m.matchedPostId)?.text ?? "";
      return { compared: stories.length, meaning, near: [], match: { storyId: s.id, claim: s.claim, claimLang: s.claimLang, verdict: s.verdict, relation: m.relation, cue: m.cue, matchedText, origin: s.origin } };
    }
    const near: { id: string; names: number; total: number }[] = [];
    for (const s of stories) {
      const r = matchToStory(engine.clusterer, s.state, ep, { hasEmbedding: !!embedding });
      if (r.band !== "unsure") continue;
      near.push({ id: s.id, names: r.sharedNames.length, total: r.total });
    }
    // Only the ones that share the most names: a place alone cannot say which of them it is, so none is singled out.
    near.sort((a, b) => b.names - a.names || b.total - a.total);
    const closest = near.filter((n) => n.names === near[0].names).slice(0, 3).map((n) => summaries.get(n.id)!);
    return { compared: stories.length, meaning, match: null, near: closest.map((n) => ({ storyId: n.id, claim: n.claim, claimLang: n.claimLang })) };
  },

  // ───── Feature-tab layers. Each reads the engine and returns data; none changes engine state. ─────

  async match(storyId: string, input: MatchInput): Promise<MatchReply | null> {
    if (!engine || !linker) return null;
    const st = engine.clusterer.narratives.get(engine.clusterer.resolve(storyId));
    if (!st) return null;
    const text = input.text.trim().slice(0, 2000);
    const images: ImageFeature[] = input.image ? [await imageFeatures(input.image, "match-m")] : [];
    // Meaning: text the feed already holds has its precomputed vector; anything else needs the model, run only on request.
    let embedding: Float32Array | null = null;
    let note: string | undefined;
    // Text the feed already holds has its meaning on file; a clear restatement of a known post borrows that
    // post's meaning (as an upload would offline); anything else needs the model, run only on request.
    const borrowed = text ? borrowFor(text) : null;
    if (!text) note = "No text to compare by meaning.";
    else if (borrowed?.kind === "exact") embedding = borrowed.from.f.embedding;
    else if (input.useModel) {
      try {
        embedding = await embed(text, () => {});
      } catch (e) {
        note = `The meaning model could not load (${(e as Error).message}).`;
      }
    }
    if (!embedding && text && borrowed) {
      embedding = borrowed.from.f.embedding;
      note = `Borrowed from a post that makes the same claim: ${quote(borrowed.from.post.text)}.`;
    } else if (!embedding && text && !note) note = "The meaning model has not run on this device yet.";
    const t = simEnd + 60_000;
    const post: Post = {
      id: "match",
      platform: input.platform ?? "relay",
      authorId: "you",
      createdAt: new Date(t).toISOString(),
      text,
      lang: isHindi(text) ? "hi" : "en",
      media: [],
      parentId: null,
      relation: "none",
      forwardCount: 0,
      fromJudge: true,
    };
    const ep: EnginePost = { post, t, f: { postId: post.id, embedding: embedding ?? new Float32Array(dim), simhash: simhash64(text), images, entities: linker.link(text) } };
    const m = matchToStory(engine.clusterer, st, ep, { hasEmbedding: !!embedding, embeddingNote: note });
    const parent = m.parentPostId ? engine.posts.find((p) => p.id === m.parentPostId) ?? null : null;
    return { ...m, parentText: parent?.text ?? null, parentPlatform: parent?.platform ?? null, disputes: parent ? deniesClaim(text, parent.text) : null };
  },

  async briefing(now: number) {
    if (!engine) return null;
    const inputs: BriefingStory[] = [];
    for (const s of summaries.values()) {
      const d = detail(s.id);
      if (!d) continue;
      // At the end of the morning each story's full check is its latest verdict, so only a replayed moment
      // needs the check run again step by step. That replay is what used to hold the first briefing up.
      const rec = now >= simEnd ? records.get(s.id)?.result : undefined;
      const tl = rec?.verdict ? { spottedT: spottedAt(s.id), points: [pointOf(d.journey.lastT, d.posts.length, rec.verdict, rec.evidence)] } : await api.timeline(s.id);
      if (!tl) continue;
      const root = d.posts.find((p) => p.id === d.journey.rootPostId)!;
      const head = d.posts.find((p) => p.id === s.claimPostId) ?? root;
      // Before the misleading version existed, the briefing can only have quoted the first post.
      const claim = Date.parse(head.createdAt) <= now ? s.claim : root.text;
      inputs.push(briefingStory(s.id, claim, d.posts, d.journey, tl.spottedT, tl.points));
    }
    return buildBriefing(inputs, now);
  },

  async forwarder(storyId: string, groupIds: string[]) {
    const d = detail(storyId);
    const tl = await api.timeline(storyId);
    if (!d || !tl) return null;
    const groups = groupIds.map((id) => RELAY_GROUPS.find((g) => g.id === id)).filter((g): g is (typeof RELAY_GROUPS)[number] => !!g);
    return forwarderPath(forwarderStory(d.posts, d.journey, tl.flaggedT, tl.flaggedLabel), groups);
  },

  pulse(t: number): Pulse | null {
    if (!engine) return null;
    let posts = 0;
    for (const p of engine.posts) if (Date.parse(p.createdAt) <= t) posts++;
    // A feed story counts once the monitor had spotted it (its cluster went active). Stories from uploads are counted by the UI.
    let stories = 0;
    for (const s of summaries.values()) {
      if (s.fromUpload) continue;
      let spotted = Infinity;
      for (const [nid, at] of promotedAt) if (at < spotted && engine.clusterer.resolve(nid) === s.id) spotted = at;
      if (spotted <= t) stories++;
    }
    return { t, posts, stories };
  },

  hindiVersion(storyId: string) {
    const d = detail(storyId);
    return d ? hindiFromStory(d.posts.map((p) => ({ lang: p.lang, text: p.text, t: Date.parse(p.createdAt) }))) : null;
  },
};

Comlink.expose(api);
