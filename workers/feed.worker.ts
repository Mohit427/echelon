/// <reference lib="webworker" />
/**
 * The feed watcher in the browser: an engine that knows nothing but the feed it is pointed at. It reads,
 * places posts into stories, checks each story it touched and ranks what a person should look at. The
 * same loop, pipeline and judge as `npm run watch` and the eval (engine/watch/watcher.ts).
 */
import * as Comlink from "comlink";
import { callOf } from "@/engine/contracts/call";
import { carriesFlag, originalPosts } from "@/engine/explain/attribution";
import { explain } from "@/engine/explain/templates";
import { adaptFeed } from "@/engine/feed/adapter";
import type { FeatureTools } from "@/engine/feed/ingest";
import { FEED_FIELDS, type FeedItem } from "@/engine/feed/schema";
import type { JudgeWeights } from "@/engine/judge/judge";
import FEED_WEIGHTS from "@/engine/judge/weights.feed.json";
import { buildJourney } from "@/engine/lineage/journey";
import { autoEntities } from "@/engine/narratives/autonames";
import { EntityLinker } from "@/engine/narratives/entities";
import type { VerificationResult } from "@/engine/router/router";
import { triage } from "@/engine/triage/score";
import { WatchLoop, type WatchSource } from "@/engine/watch/loop";
import { httpSource, replaySource } from "@/engine/watch/sources";
import { memoTools } from "@/engine/agent/tools";
import type { ArchiveImage } from "@/engine/agents/types";
import { emptyEngine, reachOf, feedSink, finalChecks, officialsOf, type VerifyContext } from "@/engine/watch/watcher";
import type { FeedPost } from "@/lib/feed";
import { against, type FeedApi, type FeedEvent, type FeedSource, type LiveStory } from "@/lib/watchFeed";
import { GAZETTEER } from "@/simulator/world";
import { embed } from "./embed";
import { feedMedia, type FeedMedia } from "./feedMedia";

const MIN_STORY = 3;
/** A file is played through in about this many reads, one a second, whatever span of time it covers. */
const FILE_READS = 40;
const FILE_EVERY = 1000;
const URL_EVERY = 5000;

let run = 0;
let paused = false;
let hurried = false;
let media: FeedMedia | null = null;

/**
 * The feed's own photo archive (archive.json picked together with it), and no other: the demo city's
 * archive has made-up captions, so a match in it would say nothing about this feed.
 */
async function archiveOf(source: FeedSource): Promise<ArchiveImage[]> {
  const f = source.kind === "file" ? source.pictures?.find((p) => /(^|[\\/])archive\.json$/i.test(p.path)) : undefined;
  try {
    const a = f ? JSON.parse(await f.file.text()) : [];
    return Array.isArray(a) ? a.filter((x) => Array.isArray(x?.variants) && x.year && x.caption) : [];
  } catch {
    return [];
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The address itself first; when the browser is not allowed to read it, through this app's server. */
const reach: typeof fetch = async (input) => {
  const url = String(input);
  try {
    return await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  } catch {
    const r = await fetch(new URL("/api/feed", self.location.origin), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }), signal: AbortSignal.timeout(12_000) });
    if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `The address could not be read (${r.status}).`);
    return r;
  }
};

const api: FeedApi = {
  async watch(source: FeedSource, onEvent: (e: FeedEvent) => void, keyframe: (video: Blob) => Promise<Blob | null>) {
    const mine = ++run;
    const live = () => mine === run;
    const say = (e: FeedEvent) => void (live() && onEvent(e));
    paused = false;
    hurried = false;

    // ── The meaning model: without it, retellings in other words cannot be joined into stories ──
    say({ type: "stage", line: "Loading the meaning model", progress: null });
    let meaning = true;
    try {
      await embed("ready", (p) => say({ type: "stage", line: "Loading the meaning model", progress: p.progress }));
    } catch {
      meaning = false;
    }
    if (!live()) return;

    media?.close();
    media = feedMedia({ files: source.kind === "file" ? (source.pictures ?? []) : [], base: source.kind === "url" ? source.url.replace("{since}", "") : (source.base ?? null), reach, keyframe });
    const pics = media;
    const linker = new EntityLinker(GAZETTEER);
    const tools: FeatureTools = {
      dim: 384,
      embed: async (t) => (meaning ? embed(t, () => {}) : null),
      link: (t) => [...new Set([...linker.link(t), ...autoEntities(t)])],
      image: pics.image,
      video: pics.video,
    };
    const engine = emptyEngine();
    const ctx: VerifyContext = { archive: await archiveOf(source), factChecks: [], simStart: NaN, namespace: "live", tools: memoTools(pics.client), embed: tools.embed, officials: officialsOf(engine), weights: FEED_WEIGHTS as JudgeWeights };
    const results = new Map<string, VerificationResult>();
    const flaggedAt = new Map<string, number>();
    const onCheck = (id: string, t: number, r: VerificationResult) => {
      results.set(id, r);
      const c = callOf(r.verdict.label, r.verdict.abstained);
      if ((c === "fake" || c === "misleading") && !flaggedAt.has(id)) flaggedAt.set(id, t);
    };

    const opened = (name: string, src: ReturnType<typeof adaptFeed>, total: number | null) => {
      const fields = FEED_FIELDS.filter((f) => src.guess.fields[f].path).map((f) => ({ field: f, from: src.guess.fields[f].path! }));
      say({ type: "opened", name, total, fields, missing: FEED_FIELDS.filter((f) => !src.guess.fields[f].path), meaning });
    };
    let feed: WatchSource;
    try {
      if (source.kind === "file") {
        const src = adaptFeed(source.text, source.name);
        if (!src.items.length) throw new Error("no posts with words or media were found in it");
        const ts = src.items.map((i) => Date.parse(i.t));
        const start = Math.min(...ts);
        const span = Math.max(...ts) - start;
        opened(source.name, src, src.items.length);
        feed = replaySource(source.name, src.items, { start: start - 1, stepMs: Math.max(1000, Math.ceil((span + 1) / FILE_READS)) });
      } else {
        const res = await reach(source.url.replace("{since}", ""));
        if (!res.ok) throw new Error(`the address answered ${res.status}`);
        const src = adaptFeed(await res.text(), /csv/.test(res.headers.get("content-type") ?? "") ? "feed.csv" : "feed");
        opened(new URL(source.url).host, src, null);
        feed = httpSource(source.url, source.url, { mapping: src.guess.mapping, fetch: reach });
      }
    } catch (e) {
      return say({ type: "error", line: `The feed could not be read: ${(e as Error).message}`, fatal: true });
    }

    let fresh: FeedItem[] = [];
    const items = new Map<string, FeedItem>();
    const place = feedSink(engine, tools, ctx, { minStory: MIN_STORY, onCheck });
    const loop = new WatchLoop(feed, async (batch, now) => {
      if (Number.isNaN(ctx.simStart)) ctx.simStart = Math.min(...batch.map((i) => Date.parse(i.t)));
      const out = await place(batch, now);
      for (const it of batch) items.set(it.id, it);
      fresh.push(...batch);
      return out;
    });

    const report = (done: boolean) => {
      const now = loop.coverage().feedNow ?? Date.now();
      const open = [...results].filter(([id]) => engine.clusterer.resolve(id) === id);
      const storyOf: Record<string, string> = {};
      const queue = triage(
        open.map(([id, r]) => {
          const members = engine.clusterer.narratives.get(id)!.members;
          return {
            storyId: id,
            call: callOf(r.verdict.label, r.verdict.abstained),
            probability: r.verdict.probability,
            texts: members.map((m) => m.post.text),
            posts: members.map((m) => ({ t: m.t, followers: items.get(m.post.id)?.author.followers ?? 0, forwards: m.post.forwardCount })),
          };
        }),
        now,
      );
      const stories = open.map(([id, r]): LiveStory => {
        const members = engine.clusterer.narratives.get(id)!.members.slice().sort((a, b) => a.t - b.t);
        for (const m of members) storyOf[m.post.id] = id;
        const x = explain(r.verdict, r.evidence, r.trace);
        const flagged = x.call === "fake" || x.call === "misleading";
        const originals = originalPosts(r.evidence, buildJourney(engine.lineage(id)!, members.map((m) => m.post)), new Set(members.filter((m) => m.post.media.length).map((m) => m.post.id)));
        const spreading = flagged ? members.filter((m) => carriesFlag(m.post, originals)) : [];
        const q = queue.find((y) => y.storyId === id);
        return {
          id,
          // A flagged story is headed by a post that spreads it, never by the genuine report or the denial.
          claim: (spreading[0] ?? members.find((m) => m.post.text.trim()) ?? members[0]).post.text,
          call: x.call,
          label: r.verdict.label,
          signals: against(r.evidence),
          probability: r.verdict.probability,
          explanation: x,
          trace: r.trace.map((t) => ({ agent: t.agent, tool: t.tool, on: t.on, input: t.input, output: t.output, status: t.status })),
          priority: q?.priority ?? null,
          why: q?.why ?? null,
          postIds: members.map((m) => m.post.id),
          spreading: spreading.map((m) => m.post.id),
          pictures: [...new Map(members.flatMap((m) => m.post.media).map((x) => [x.sha256, x])).values()].slice(0, 6).map((x) => pics.note(x.src, x.type)),
          flaggedAt: flagged ? (flaggedAt.get(id) ?? null) : null,
        };
      });
      const posts = fresh.map((i): FeedPost => ({ id: i.id, t: Date.parse(i.t), platform: i.platform, type: i.type, lang: i.lang ?? "", handle: i.author.handle, verified: i.author.verified ?? false, text: i.text.slice(0, 500), media: i.media.length > 0, thumb: i.media[0] ? pics.thumb(i.media[0].src) : null, story: null }));
      fresh = [];
      say({ type: "read", posts, stories, storyOf, now, at: Date.now(), done, setAside: loop.coverage().setAside?.length ?? 0, reach: reachOf(engine, MIN_STORY), pictures: pics.counts() });
    };

    while (live()) {
      if (paused) {
        await wait(150);
        continue;
      }
      const t0 = performance.now();
      try {
        const r = await loop.tick();
        if (!live()) return;
        if (r.done) await finalChecks(engine, ctx, MIN_STORY, loop.coverage().feedNow ?? Date.now(), onCheck);
        report(r.done);
        if (r.done) return;
        if (r.backlog) continue;
      } catch (e) {
        // A source that fails is read again next time; nothing it holds is lost.
        say({ type: "error", line: `The last read failed (${(e as Error).message}). Trying again.`, fatal: false });
      }
      const every = source.kind === "url" ? URL_EVERY : FILE_EVERY;
      for (let left = every - (performance.now() - t0); left > 0 && live() && !(hurried && source.kind === "file"); left -= 100) await wait(100);
    }
  },
  pause: (on) => void (paused = on),
  hurry: () => {
    paused = false;
    hurried = true;
  },
  stop: () => void run++,
};

Comlink.expose(api);
