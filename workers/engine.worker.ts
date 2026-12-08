/// <reference lib="webworker" />
/**
 * The Echelon engine, off the main thread. Loads the static seed data with real
 * byte-level progress, then replays the feed through online clustering.
 */
import * as Comlink from "comlink";
import type { Platform } from "@/engine/contracts";
import { EchelonEngine, type FeaturesData, type SeedData } from "@/engine/runtime/engine";
import type { Alert, EngineApi, FeedItem, LoadProgress, LoadResult, TickResult } from "./protocol";

let engine: EchelonEngine | null = null;
let data: { seed: SeedData; features: FeaturesData; embeddings: Int8Array } | null = null;
let alertSeq = 0;
/** Per narrative: platforms already announced, and whether a surge was announced. */
const seenPlatforms = new Map<string, Set<Platform>>();
const surged = new Set<string>();

const PLATFORM_NAME: Record<Platform, string> = { chirp: "Chirp", relay: "Relay", reel: "Reel" };
const SURGE_PER_HOUR = 20;

async function fetchWithProgress(url: string, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Could not load ${url} (${res.status})`);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
    onBytes(value.byteLength);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out.buffer;
}

const fmtKB = (n: number) => `${Math.round(n / 1024).toLocaleString("en-IN")} KB`;

const api: EngineApi = {
  async load(onProgress: (p: LoadProgress) => void): Promise<LoadResult> {
    const files = [
      { key: "seed", url: "/data/seed.json", label: "seed feed" },
      { key: "features", url: "/data/features.json", label: "fingerprints" },
      { key: "embeddings", url: "/data/embeddings.bin", label: "embeddings" },
      { key: "manifest", url: "/data/media-manifest.json", label: "media manifest" },
    ] as const;
    // Sizes are only known after the fact (responses may be compressed), so the
    // download share of the bar advances per finished file plus bytes in flight.
    let received = 0;
    const bufs: Record<string, ArrayBuffer> = {};
    onProgress({ progress: 0.02, line: "starting engine worker" });
    await Promise.all(
      files.map(async (f, i) => {
        bufs[f.key] = await fetchWithProgress(f.url, (n) => {
          received += n;
        });
        onProgress({
          progress: 0.05 + (0.55 * Object.keys(bufs).length) / files.length,
          line: `loaded ${f.label} · ${fmtKB(bufs[f.key].byteLength)}`,
        });
        void i;
      }),
    );
    const dec = new TextDecoder();
    const seed: SeedData = JSON.parse(dec.decode(bufs.seed));
    const features: FeaturesData = JSON.parse(dec.decode(bufs.features));
    const manifest: Record<string, { src: string; poster?: string; placeholder?: boolean }> = JSON.parse(
      dec.decode(bufs.manifest),
    );
    const embeddings = new Int8Array(bufs.embeddings);
    onProgress({ progress: 0.68, line: `parsed ${seed.posts.length.toLocaleString("en-IN")} posts · ${fmtKB(received)} total` });

    data = { seed, features, embeddings };
    engine = new EchelonEngine(seed, features, embeddings);
    // Warm the feature cache in slices so progress is real and the worker stays responsive.
    const posts = engine.posts;
    const slice = 150;
    for (let i = 0; i < posts.length; i += slice) {
      for (let j = i; j < Math.min(i + slice, posts.length); j++) engine.enginePost(posts[j]);
      onProgress({
        progress: 0.7 + (0.28 * Math.min(i + slice, posts.length)) / posts.length,
        line: `indexing ${Math.min(i + slice, posts.length).toLocaleString("en-IN")} / ${posts.length.toLocaleString("en-IN")} posts`,
      });
      await new Promise((r) => setTimeout(r, 0));
    }
    onProgress({ progress: 1, line: `engine ready · ${features.model.split("/")[1]} · ${features.dim}-d` });

    return {
      simStart: Date.parse(seed.simStart),
      simEnd: Date.parse(seed.simEnd),
      totalPosts: seed.posts.length,
      accounts: seed.accounts,
      placeholderSrcs: Object.values(manifest)
        .filter((m) => m.placeholder)
        .flatMap((m) => [m.src, m.poster].filter((x): x is string => Boolean(x))),
      model: features.model,
    };
  },

  tick(t: number): TickResult {
    if (!engine) throw new Error("Engine not loaded");
    const events = engine.advanceTo(t);
    const clusterer = engine.clusterer;
    const feed: FeedItem[] = [];
    const alerts: Alert[] = [];
    const postById = new Map(engine.posts.slice(Math.max(0, engine.ingestedCount - events.length - 1), engine.ingestedCount).map((p) => [p.id, p]));

    for (const e of events) {
      if (e.type === "assigned") {
        const nid = clusterer.resolve(e.a.narrativeId);
        const n = clusterer.narratives.get(nid)!;
        feed.push({
          post: postById.get(e.postId)!,
          narrativeId: nid,
          kind: e.a.kind,
          score: Math.round(e.a.score * 100) / 100,
          active: n.status === "active",
        });
        if (n.status !== "active") continue;
        // Cross-platform hop: a narrative reaches a platform it was not on.
        const seen = seenPlatforms.get(nid);
        const platform = postById.get(e.postId)!.platform;
        if (seen && !seen.has(platform)) {
          seen.add(platform);
          const mins = Math.round((e.t - n.firstSeen) / 60_000);
          alerts.push({
            id: `al-${++alertSeq}`,
            kind: "hop",
            t: e.t,
            narrativeId: nid,
            title: `${nid} reached ${PLATFORM_NAME[platform]}`,
            detail: `${mins} min after first sighting · now on ${[...seen].map((p) => PLATFORM_NAME[p]).join(", ")}`,
            platforms: [...seen],
          });
        }
        // Surge: velocity crosses the bar within the trailing simulated hour.
        if (!surged.has(nid)) {
          const lastHour = n.members.filter((m) => m.t > e.t - 3_600_000).length;
          if (lastHour >= SURGE_PER_HOUR) {
            surged.add(nid);
            alerts.push({
              id: `al-${++alertSeq}`,
              kind: "surge",
              t: e.t,
              narrativeId: nid,
              title: `${nid} is surging`,
              detail: `${lastHour} posts in the last simulated hour`,
            });
          }
        }
      } else if (e.type === "promoted") {
        const nid = clusterer.resolve(e.narrativeId);
        const n = clusterer.narratives.get(nid)!;
        seenPlatforms.set(nid, new Set(n.platforms));
        alerts.push({
          id: `al-${++alertSeq}`,
          kind: "new_narrative",
          t: e.t,
          narrativeId: nid,
          title: `New narrative ${nid}`,
          detail: engine.summary(n).claim,
          platforms: [...n.platforms],
        });
      } else if (e.type === "merged") {
        const into = clusterer.narratives.get(e.m.into)!;
        for (const p of clusterer.narratives.get(e.m.from)!.platforms) seenPlatforms.get(e.m.into)?.add(p);
        alerts.push({
          id: `al-${++alertSeq}`,
          kind: "merge",
          t: e.t,
          narrativeId: e.m.into,
          title: `${e.m.from} folded into ${e.m.into}`,
          detail: `Centroids converged (${Math.round(e.m.similarity * 100)}%) · ${into.members.length} posts`,
        });
      }
    }

    const narratives = engine.narratives();
    let candidates = 0;
    for (const n of clusterer.narratives.values()) if (n.status === "candidate") candidates++;
    return {
      now: engine.now,
      ingested: engine.ingestedCount,
      done: engine.ingestedCount >= engine.posts.length,
      // Only the newest items matter to the stream; at 20x a tick can carry dozens.
      feed: feed.slice(-40),
      alerts,
      narratives,
      candidates,
    };
  },

  narrative(id: string) {
    return engine?.narrative(id) ?? null;
  },

  posts(ids: string[]) {
    if (!engine) return [];
    const want = new Set(ids);
    return engine.posts.filter((p) => want.has(p.id));
  },

  reset() {
    if (!data) return;
    engine = new EchelonEngine(data.seed, data.features, data.embeddings);
    seenPlatforms.clear();
    surged.clear();
  },
};

Comlink.expose(api);
