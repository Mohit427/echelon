/// <reference lib="webworker" />
/**
 * The Echelon engine, off the main thread. Loads the static seed data with real
 * byte-level progress, reads the whole simulated morning through online
 * clustering, then answers questions about individual stories.
 */
import * as Comlink from "comlink";
import { buildJourney } from "@/engine/lineage/journey";
import { EchelonEngine, type FeaturesData, type SeedData } from "@/engine/runtime/engine";
import type { Analysis, EngineApi, LoadProgress, StoryDetail, StorySummary } from "./protocol";

let engine: EchelonEngine | null = null;
const details = new Map<string, StoryDetail>();

/** A story names a place or organisation and has enough posts to have a shape. */
const MIN_STORY_POSTS = 8;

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
const yieldToEvents = () => new Promise((r) => setTimeout(r, 0));

function detail(id: string): StoryDetail | null {
  const hit = details.get(id);
  if (hit) return hit;
  if (!engine) return null;
  const n = engine.narrative(id);
  if (!n?.lineage) return null;
  const want = new Set(n.memberIds);
  const posts = engine.posts.filter((p) => want.has(p.id));
  const d: StoryDetail = { id: n.id, journey: buildJourney(n.lineage, posts), posts };
  details.set(id, d);
  return d;
}

const api: EngineApi = {
  async analyse(onProgress: (p: LoadProgress) => void): Promise<Analysis> {
    const files = [
      { key: "seed", url: "/data/seed.json", label: "posts" },
      { key: "features", url: "/data/features.json", label: "fingerprints" },
      { key: "embeddings", url: "/data/embeddings.bin", label: "meaning vectors" },
      { key: "manifest", url: "/data/media-manifest.json", label: "media list" },
    ] as const;
    const bufs: Record<string, ArrayBuffer> = {};
    onProgress({ progress: 0.02, line: "Starting the engine" });
    await Promise.all(
      files.map(async (f) => {
        bufs[f.key] = await fetchWithProgress(f.url, () => {});
        onProgress({
          progress: 0.04 + (0.36 * Object.keys(bufs).length) / files.length,
          line: `Loaded ${f.label} (${fmtKB(bufs[f.key].byteLength)})`,
        });
      }),
    );
    const dec = new TextDecoder();
    const seed: SeedData = JSON.parse(dec.decode(bufs.seed));
    const features: FeaturesData = JSON.parse(dec.decode(bufs.features));
    const manifest: Record<string, { src: string; poster?: string; placeholder?: boolean }> = JSON.parse(
      dec.decode(bufs.manifest),
    );
    engine = new EchelonEngine(seed, features, new Int8Array(bufs.embeddings));
    details.clear();

    // Read the morning in slices of simulated time so progress is real and the worker stays responsive.
    const start = Date.parse(seed.simStart);
    const end = Date.parse(seed.simEnd);
    const step = 10 * 60_000;
    for (let t = start + step; ; t += step) {
      engine.advanceTo(Math.min(t, end));
      onProgress({
        progress: 0.42 + (0.56 * engine.ingestedCount) / engine.posts.length,
        line: `Reading posts: ${engine.ingestedCount.toLocaleString("en-IN")} of ${engine.posts.length.toLocaleString("en-IN")}`,
      });
      await yieldToEvents();
      if (t >= end) break;
    }
    engine.runAll();

    const stories: StorySummary[] = [];
    let chatterClusters = 0;
    let chatterPosts = 0;
    let clustered = 0;
    for (const s of engine.narratives()) {
      clustered += s.size;
      if (s.entities.length === 0 || s.size < MIN_STORY_POSTS) {
        chatterClusters++;
        chatterPosts += s.size;
        continue;
      }
      const d = detail(s.id)!;
      const j = d.journey;
      stories.push({
        id: s.id,
        claim: d.posts.find((p) => p.id === j.rootPostId)?.text ?? s.claim,
        claimLang: d.posts.find((p) => p.id === j.rootPostId)?.lang ?? s.claimLang,
        posts: j.posts,
        accounts: j.accounts,
        platforms: j.platformFirst.map((x) => x.platform),
        langs: j.langs,
        firstT: j.firstT,
        lastT: j.lastT,
        versions: j.versions,
        hasMedia: s.hasMedia,
      });
    }
    // Ranked by reach: posts, then platforms. Verdicts will re-rank by risk once they exist.
    stories.sort((a, b) => b.posts - a.posts || b.platforms.length - a.platforms.length);
    onProgress({ progress: 1, line: `Found ${stories.length} stories` });

    return {
      simStart: start,
      simEnd: end,
      totalPosts: seed.posts.length,
      stories,
      chatter: { clusters: chatterClusters, posts: chatterPosts },
      unclustered: seed.posts.length - clustered,
      accounts: seed.accounts,
      placeholderSrcs: Object.values(manifest)
        .filter((m) => m.placeholder)
        .flatMap((m) => [m.src, m.poster].filter((x): x is string => Boolean(x))),
      model: features.model,
    };
  },

  story(id: string) {
    return detail(id);
  },
};

Comlink.expose(api);
