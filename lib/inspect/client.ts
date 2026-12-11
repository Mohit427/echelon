/**
 * Runs the upload inspector from the browser: prepares the media (large images shrunk, videos read
 * into keyframes and a sound track), calls the /api/inspect routes in parallel, and reports each
 * result as it lands so the report fills in live.
 */
import type { ImageInspection, TextInspection, TranscriptInspection, VideoInspection } from "./types";
import { readMetadata, type MetadataReading } from "./metadata";

export interface InspectReport {
  id: string;
  startedAt: number;
  input: { text: string; fileName: string | null; fileType: "image" | "video" | null; preview: string | null; duration: number | null };
  image?: ImageInspection;
  video?: VideoInspection;
  /** Keyframe pictures for the video timeline (object URLs), with their times. */
  keyframes?: { t: number; src: string }[];
  metadata?: MetadataReading;
  text?: TextInspection;
  transcript?: TranscriptInspection;
  spoken?: TextInspection;
  /** Steps still running, by name. */
  pending: string[];
  errors: string[];
}

const BODY = 4.3 * 1024 * 1024;

async function shrink(blob: Blob, maxEdge: number, quality = 0.9): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  const c = new OffscreenCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale));
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.convertToBlob({ type: "image/jpeg", quality });
}

async function post<T>(url: string, body: FormData | object): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    ...(body instanceof FormData ? { body } : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
    signal: AbortSignal.timeout(65_000),
  });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `the check answered ${res.status}`);
  return j;
}

export async function inspect(input: { text: string; file: File | null }, update: (r: InspectReport) => void): Promise<InspectReport> {
  const kind = input.file ? (input.file.type.startsWith("video/") ? "video" : "image") : null;
  let r: InspectReport = {
    id: `I-${Date.now().toString(36)}`,
    startedAt: Date.now(),
    input: { text: input.text, fileName: input.file?.name ?? null, fileType: kind, preview: input.file ? URL.createObjectURL(input.file) : null, duration: null },
    pending: [],
    errors: [],
  };
  const set = (p: Partial<InspectReport>) => update((r = { ...r, ...p }));
  const step = async (name: string, run: () => Promise<void>) => {
    set({ pending: [...r.pending, name] });
    try {
      await run();
    } catch (e) {
      set({ errors: [...r.errors, `${name}: ${(e as Error).message}`] });
    } finally {
      set({ pending: r.pending.filter((p) => p !== name) });
    }
  };
  const checkText = (text: string, field: "text" | "spoken") => step(field === "text" ? "Checking the claims" : "Checking what is said", async () => set({ [field]: await post<TextInspection>("/api/inspect/text", { text: text.slice(0, 4000) }) }));

  const jobs: Promise<void>[] = [];
  if (input.text.trim()) jobs.push(checkText(input.text.trim(), "text"));

  if (kind === "image") {
    const file = input.file!;
    jobs.push(step("Reading the file's metadata", async () => set({ metadata: await readMetadata(file) })));
    jobs.push(
      step("Looking for AI generation and face swaps", async () => {
        const send = file.size > BODY ? await shrink(file, 2048) : file;
        const form = new FormData();
        form.append("media", send, file.name);
        set({ image: await post<ImageInspection>("/api/inspect/image", form) });
      }),
    );
  }

  if (kind === "video") {
    const file = input.file!;
    jobs.push(
      step("Reading the video", async () => {
        const { readVideo, videoDuration, VIDEO_LIMITS } = await import("@/lib/forensics/video");
        const seconds = await videoDuration(file);
        if (seconds > VIDEO_LIMITS.seconds) throw new Error(`the video is ${Math.round(seconds)} seconds long; the limit is 60`);
        const v = await readVideo(file);
        set({ input: { ...r.input, duration: v.duration }, keyframes: v.frames.map((f, i) => ({ t: i, src: URL.createObjectURL(f) })) });
        await step("Scoring frames for deepfakes and AI generation, and the voice", async () => {
          const form = new FormData();
          const audio = v.audio && v.audio.size < 2.5 * 1024 * 1024 ? v.audio : null;
          // Still frames, not the clip: video analysis is not part of Sightengine's free plan.
          const n = v.frames.length;
          const pick = n <= 8 ? [...Array(n).keys()] : Array.from({ length: 8 }, (_, i) => Math.round((i * (n - 1)) / 7));
          for (const i of pick) {
            form.append("frames", await shrink(v.frames[i], 1280, 0.88), `f${i}.jpg`);
            form.append("t", String(i));
          }
          if (audio) form.append("audio", audio, "sound.wav");
          const out = await post<{ inspection: VideoInspection; transcript: TranscriptInspection }>("/api/inspect/video", form);
          set({ video: out.inspection, transcript: out.transcript });
          if (out.transcript.text) await checkText(out.transcript.text, "spoken");
        });
      }),
    );
  }
  await Promise.all(jobs);
  return r;
}
