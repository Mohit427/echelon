/**
 * The Node side of the agent: feature tools (meaning model with a disk cache, names from the
 * gazetteer and from the words, image fingerprints with sharp, video keyframes with ffmpeg),
 * an empty engine for a fresh feed, and story verification. Shared by scripts/watch.ts and
 * scripts/eval.ts so the numbers come from exactly what watches.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import sharp from "sharp";
import type { ArchiveImage, FactCheckRecord } from "../../engine/agents/types";
import type { FeatureTools } from "../../engine/feed/ingest";
import { cropVariantHashes, dhash64, phash64, trimUniformBorders } from "../../engine/fingerprint";
import { buildJourney } from "../../engine/lineage/journey";
import { autoEntities } from "../../engine/narratives/autonames";
import { FEED_CLUSTER_CONFIG, type ClusterConfig } from "../../engine/narratives/cluster";
import { EntityLinker } from "../../engine/narratives/entities";
import type { ImageFeature } from "../../engine/narratives/features";
import { verifyStory, type VerificationResult } from "../../engine/router/router";
import { httpTools, memoTools, recordTools, replayTools, type ReplayFile, type ToolClient } from "../../engine/agent/tools";
import { EchelonEngine } from "../../engine/runtime/engine";
import { GAZETTEER } from "../../simulator/world";

export const ROOT = path.resolve(import.meta.dirname, "../..");
const CACHE = path.join(ROOT, "data/.cache/e5-cache.json");

type Extract = (t: string, o: object) => Promise<{ data: Float32Array }>;

async function featuresOf(bytes: Buffer, mediaId: string): Promise<ImageFeature> {
  const { data, info } = await sharp(bytes).grayscale().raw().toBuffer({ resolveWithObject: true });
  const gray = trimUniformBorders({ width: info.width, height: info.height, data: new Uint8Array(data) });
  return { mediaId, sha256: createHash("sha256").update(bytes).digest("hex"), phash: phash64(gray), dhash: dhash64(gray), variants: cropVariantHashes(gray), aspect: gray.width / gray.height };
}

/** A media path: absolute, relative to the feed's folder, or (as the folder source gives them) to the working folder. */
function localPath(src: string, base: string): string {
  if (path.isAbsolute(src)) return src;
  const inBase = path.join(base, src);
  return fs.existsSync(inBase) ? inBase : path.resolve(src);
}

async function bytesOf(src: string, base: string): Promise<Buffer> {
  if (/^https?:/.test(src)) return Buffer.from(await (await fetch(src, { signal: AbortSignal.timeout(8000) })).arrayBuffer());
  return fs.readFileSync(localPath(src, base));
}

export interface NodeTools extends FeatureTools {
  /** Write new meaning vectors to the disk cache. */
  flush(): void;
}

/**
 * `mediaBase`: folder relative media paths are read from. `model: false` skips the meaning model
 * (every post then has no meaning vector, and says so).
 */
export async function nodeTools(opts: { model?: boolean; mediaBase?: string } = {}): Promise<NodeTools> {
  const base = opts.mediaBase ?? ROOT;
  const linker = new EntityLinker(GAZETTEER);
  const extractor: Extract | null = opts.model === false ? null : ((await (await import("@huggingface/transformers")).pipeline("feature-extraction", "Xenova/multilingual-e5-small", { dtype: "q8" })) as unknown as Extract);
  const cache = new Map<string, string>(fs.existsSync(CACHE) ? Object.entries(JSON.parse(fs.readFileSync(CACHE, "utf8"))) : []);
  let dirty = false;
  return {
    dim: 384,
    async embed(t) {
      if (!extractor) return null;
      const hit = cache.get(t);
      if (hit) return new Float32Array(Uint8Array.from(Buffer.from(hit, "base64")).buffer);
      const v = Float32Array.from((await extractor("query: " + t, { pooling: "mean", normalize: true })).data);
      cache.set(t, Buffer.from(v.buffer).toString("base64"));
      dirty = true;
      return v;
    },
    // Known names from the gazetteer, and names read from the words for places it does not know.
    link: (t) => [...new Set([...linker.link(t), ...autoEntities(t)])],
    image: async (src, mediaId) => featuresOf(await bytesOf(src, base), mediaId),
    video: async (src, mediaId) => {
      // One keyframe a second in, decoded by ffmpeg: the same image chain then applies to it.
      const file = /^https?:/.test(src) ? src : localPath(src, base);
      const out = path.join(os.tmpdir(), `echelon-kf-${process.pid}-${mediaId.replace(/\W/g, "_")}.png`);
      try {
        execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-ss", "1", "-i", file, "-frames:v", "1", out]);
        return await featuresOf(fs.readFileSync(out), mediaId);
      } finally {
        fs.rmSync(out, { force: true });
      }
    },
    flush() {
      if (!dirty) return;
      fs.mkdirSync(path.dirname(CACHE), { recursive: true });
      fs.writeFileSync(CACHE, JSON.stringify(Object.fromEntries(cache)));
      dirty = false;
    },
  };
}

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
}

export async function verifyNarrative(engine: EchelonEngine, id: string, ctx: VerifyContext): Promise<VerificationResult> {
  const st = engine.clusterer.narratives.get(id)!;
  const journey = buildJourney(engine.lineage(id)!, st.members.map((m) => m.post));
  return verifyStory({ storyId: id, posts: st.members, journey, accounts: engine.accounts, ...ctx });
}

/**
 * The tool client for a run: "live" (the service at TOOLS_URL, recorded so the run can be replayed),
 * "replay" (a recorded file), or "none". "auto" uses the service when it answers, else the replay file
 * when there is one, else none.
 */
export async function toolsFor(mode: string, replayPath: string, mediaBase: string): Promise<{ client: ToolClient | undefined; recorder: (ToolClient & { file(): ReplayFile }) | null; mode: string }> {
  const url = process.env.TOOLS_URL ?? "http://127.0.0.1:8765";
  const up = mode === "none" || mode === "replay" ? false : await fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
  if (up) {
    const rec = recordTools(httpTools(url, (src) => localPath(src, mediaBase)));
    return { client: memoTools(rec), recorder: rec, mode: "live" };
  }
  if (mode === "live") throw new Error(`The tool service is not answering at ${url}. Start it: services/tools/.venv/Scripts/python -m uvicorn app:app --app-dir services/tools --port 8765`);
  if (mode !== "none" && fs.existsSync(replayPath)) return { client: memoTools(replayTools(JSON.parse(fs.readFileSync(replayPath, "utf8")))), recorder: null, mode: "replay" };
  return { client: undefined, recorder: null, mode: "none" };
}
