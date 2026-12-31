/// <reference lib="webworker" />
/**
 * A feed's pictures, for the watcher in the browser: finds each one's bytes (picked with the feed, or
 * at an address), fingerprints it, and answers the planner's questions about it. Everything runs in this
 * browser except the AI-image score, which this app's own server works out with its local model.
 * Nothing goes to an outside service. A video is one frame, taken a second in.
 */
import { ToolUnavailable, type ToolClient } from "@/engine/agent/tools";
import { fromHex64, hamming64 } from "@/engine/fingerprint";
import type { ImageFeature } from "@/engine/narratives/features";
import { imageFeatures } from "@/lib/forensics/image";
import { readMetadata, type MetadataReading } from "@/lib/inspect/metadata";
import { readWords, type OcrReading } from "@/lib/inspect/ocr";
import { AI_LINE, type PictureCounts, type PictureNote } from "@/lib/watchFeed";

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_SEND = 4 * 1024 * 1024;
/** Word readers side by side, and how many pictures may be read before anybody asks for them. */
const LANES = 3;
const AHEAD = 9;
const TYPE: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime" };
const extOf = (src: string) => src.split(/[?#]/)[0].split(".").pop()!.toLowerCase();
const tidy = (p: string) => decodeURIComponent(p).replace(/\\/g, "/").replace(/^\.?\//, "").toLowerCase();

export interface FeedMedia {
  image(src: string, id: string): Promise<ImageFeature | null>;
  video(src: string, id: string): Promise<ImageFeature | null>;
  client: ToolClient;
  counts(): PictureCounts;
  /** An address the page can show, once the picture has been read. */
  thumb(src: string): string | null;
  /** What was found out about one picture so far. */
  note(src: string, type: "image" | "video" | "audio"): PictureNote;
  close(): void;
}

export function feedMedia(opts: { files: { path: string; file: Blob }[]; base: string | null; reach: typeof fetch; keyframe: (video: Blob) => Promise<Blob | null> }): FeedMedia {
  const byPath = new Map(opts.files.map((f) => [tidy(f.path), f.file]));
  const byName = new Map<string, Blob>();
  for (const f of opts.files) byName.set(tidy(f.path).split("/").pop()!, f.file);

  /** Stills by address: a picture itself, or the frame of a video. */
  const stills = new Map<string, Promise<Blob>>();
  const seen = new Map<string, ImageFeature>();
  const urls = new Map<string, string>();
  const failed = new Set<string>();
  const videos = new Set<string>();
  const ai = new Map<string, Promise<number>>();
  const aiDone = new Map<string, number>();
  const words = new Map<string, Promise<OcrReading>>();
  const wordsDone = new Map<string, OcrReading>();
  const meta = new Map<string, Promise<MetadataReading>>();
  const metaDone = new Map<string, MetadataReading>();

  const picked = (src: string): Blob | undefined => {
    const want = tidy(src);
    const exact = byPath.get(want);
    if (exact) return exact;
    for (const [p, b] of byPath) if (p.endsWith(`/${want}`)) return b;
    return byName.get(want.split("/").pop()!);
  };
  const bytes = async (src: string): Promise<Blob> => {
    const mine = /^(https?|data):/i.test(src) ? undefined : picked(src);
    if (mine) return mine;
    if (!/^(https?|data):/i.test(src) && !opts.base) throw new Error("this file was not picked together with the feed");
    const url = /^data:/i.test(src) ? src : new URL(src, opts.base ?? undefined).href;
    const r = await (/^data:/i.test(url) ? fetch(url) : opts.reach(url));
    if (!r.ok) throw new Error(`the address answered ${r.status}`);
    const b = await r.blob();
    if (b.size > MAX_BYTES) throw new Error("it is over 15 MB");
    return /^(image|video)\//.test(b.type) ? b : new Blob([b], { type: TYPE[extOf(src)] ?? "image/jpeg" });
  };
  const still = (src: string, video = videos.has(src)): Promise<Blob> => {
    let s = stills.get(src);
    if (!s) {
      s = (async () => {
        const b = await bytes(src);
        if (!video) return b;
        const f = await opts.keyframe(b);
        if (!f) throw new Error("no frame could be read from this video");
        return f;
      })();
      s.then(
        (b) => urls.set(src, URL.createObjectURL(b)),
        () => failed.add(src),
      );
      stills.set(src, s);
    }
    return s;
  };
  let lane = 0;
  let waiting = 0;
  const readOf = (src: string) =>
    once(words, wordsDone, src, async () => {
      waiting++;
      try {
        return await readWords(await open(src), lane++ % LANES);
      } finally {
        waiting--;
      }
    });
  const read = async (src: string, id: string, video: boolean) => {
    if (video) videos.add(src);
    try {
      const f = await imageFeatures(await still(src, video), id);
      if (!seen.has(f.sha256)) {
        seen.set(f.sha256, f);
        // Reading words is the slow part, so it starts while the rest of the batch is still coming in.
        if (waiting < AHEAD) void readOf(src).catch(() => {});
      }
      return f;
    } catch (e) {
      failed.add(src);
      throw e;
    }
  };
  const open = (src: string) =>
    still(src).catch((e: Error) => {
      throw new ToolUnavailable(`The picture could not be opened: ${e.message}.`);
    });
  const once = <T>(memo: Map<string, Promise<T>>, done: Map<string, T>, src: string, run: () => Promise<T>) => {
    if (!memo.has(src)) {
      const p = run();
      p.then((v) => done.set(src, v), () => {});
      memo.set(src, p);
    }
    return memo.get(src)!;
  };
  const timed = async <T extends object>(run: () => Promise<T>) => {
    const t = performance.now();
    return { ...(await run()), version: "browser", ms: Math.round(performance.now() - t) };
  };

  const client: ToolClient = {
    provider: "this browser and this app's own server",
    aiNote: "one detector cannot decide: it also gives 99% to a real flood photo of ours",
    nearDuplicate: (q) =>
      timed(async () => {
        const mine = seen.get(q.id);
        if (!mine) throw new ToolUnavailable("The picture could not be opened, so it was not compared with earlier ones.");
        const v = [mine.phash, ...mine.variants].map(asBig);
        const matches = [...seen.values()]
          .filter((x) => x.sha256 !== q.id)
          .map((x) => ({ id: x.sha256, d: Math.min(...[x.phash, ...x.variants].flatMap((y) => v.map((z) => hamming64(z, asBig(y))))) }))
          .filter((x) => x.d <= 10)
          .sort((a, b) => a.d - b.d)
          .slice(0, 4);
        // 6 bits of 64 apart is the line the archive search uses; it reads as 0.9 on this scale.
        return { matches: matches.map((m) => ({ id: m.id, cosine: Math.round((1 - m.d / 64) * 100) / 100 })) };
      }),
    aiImage: (src) =>
      timed(async () => ({
        p_ai: await once(ai, aiDone, src, async () => {
          const b = await open(src);
          if (b.size > MAX_SEND) throw new ToolUnavailable("The picture is over 4 MB, so the AI-image detector did not read it.");
          const r = await fetch(new URL("/api/feed/image", self.location.origin), { method: "POST", headers: { "content-type": "application/octet-stream" }, body: b, signal: AbortSignal.timeout(30_000) }).catch(() => null);
          const j = (await r?.json().catch(() => null)) as { score?: number; error?: string } | null;
          if (!r?.ok || typeof j?.score !== "number") throw new ToolUnavailable(j?.error ?? "The local AI-image detector did not answer.");
          return j.score;
        }),
      })),
    ocr: (src) =>
      timed(async () => {
        const w = await readOf(src);
        if (w.status === "failed") throw new ToolUnavailable("The words in the picture could not be read.");
        return { text: w.text, words: w.text.split(/\s+/).filter(Boolean).length, confidence: Math.round(w.confidence) };
      }),
    metadata: (src) =>
      timed(async () => {
        // A frame says nothing about the video file it came from.
        if (videos.has(src)) throw new ToolUnavailable("Metadata is read from pictures only, not from videos.");
        const m = await once(meta, metaDone, src, async () => readMetadata(await open(src)));
        const exif: Record<string, string> = {};
        if (m.camera) exif.Make = m.camera;
        if (m.software) exif.Software = m.software;
        if (m.taken) exif.DateTimeOriginal = m.taken;
        return { exif, c2pa: { present: m.contentCredentials || Boolean(m.aiMarker), claimGenerator: m.aiMarker, actions: m.aiMarker ? ["trainedAlgorithmicMedia"] : [], note: "read, not verified" } };
      }),
    transcript: async () => {
      throw new ToolUnavailable("Speech is not turned into text on this screen, so what is said was not checked.");
    },
  };

  return {
    image: (src, id) => read(src, id, false),
    video: (src, id) => read(src, id, true),
    client,
    counts: () => ({ read: [...urls.keys()].filter((s) => !videos.has(s)).length, videos: [...urls.keys()].filter((s) => videos.has(s)).length, failed: failed.size }),
    thumb: (src) => urls.get(src) ?? null,
    note(src, type) {
      const lines: string[] = [];
      const name = src.startsWith("data:") ? "picture" : (src.split(/[\\/]/).pop() ?? src);
      if (type === "audio") return { src: null, name, type, lines: ["Sound: not checked. Voice clones and speech are not read on this screen."] };
      if (failed.has(src)) return { src: null, name, type, lines: [`Not checked: the ${type === "video" ? "video" : "picture"} could not be opened.`] };
      const w = wordsDone.get(src);
      if (w) lines.push(w.status === "ok" && w.confidence < 60 ? "No words in it that could be read clearly." : w.status === "ok" ? `Words in it: “${w.text.replace(/\s+/g, " ").slice(0, 160)}”` : w.status === "empty" ? "No words in it." : "Words: could not be read.");
      const p = aiDone.get(src);
      if (p !== undefined) lines.push(AI_LINE(p));
      const m = metaDone.get(src);
      if (m) lines.push(m.aiMarker ? `${m.aiMarker}.` : m.camera ? `Camera in the file: ${m.camera}${m.taken ? `, ${m.taken.slice(0, 10)}` : ""}.` : m.contentCredentials ? "It carries content credentials (not verified here)." : "No camera details in the file. Most shared pictures have none.");
      if (!lines.length) lines.push("Compared with the feed's other pictures only.");
      if (type === "video") lines.push("One frame was looked at. Face swap, lip sync and the voice were not checked.");
      return { src: urls.get(src) ?? null, name, type, lines };
    },
    close() {
      for (const u of urls.values()) URL.revokeObjectURL(u);
      urls.clear();
    },
  };
}

const asBig = (v: string | bigint) => (typeof v === "bigint" ? v : fromHex64(v));
