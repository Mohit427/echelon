/**
 * Runs the upload inspector from the browser: prepares the media (large images shrunk, videos read
 * into keyframes and a sound track), calls the /api/inspect routes in parallel, and reports each
 * result as it lands so the report fills in live.
 */
import type { ImageInspection, TextInspection, TranscriptInspection, VideoInspection } from "./types";
import { readMetadata, type MetadataReading } from "./metadata";
import { readWords, type OcrReading } from "./ocr";
import { lookUp, type WatchedCheck, type WordsFrom } from "./watched";
import { getEngine } from "@/lib/engineClient";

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
  /** What the watched stories say about the words, by where the words came from. */
  watched?: WatchedCheck;
  /** The words read in an uploaded image. */
  ocr?: OcrReading;
  /** The checks run on those words. */
  written?: TextInspection;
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
  }).catch((e: Error) => {
    throw new Error(e.name === "TimeoutError" ? "It took too long. Try again." : "Echelon's server could not be reached. Check the connection and try again.");
  });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? "The check is not answering just now. Try again in a minute.");
  return j;
}

type Field = "text" | "spoken" | "written";
const FROM: Record<Field, WordsFrom> = { text: "text", spoken: "video", written: "image" };
const NAME: Record<Field, string> = { text: "Checking the claims", spoken: "Checking what is said", written: "Checking the words in the image" };

/** Holds one report while steps run on it side by side, and hands every change to the page. */
function runner(start: InspectReport, update: (r: InspectReport) => void) {
  let r = start;
  const set = (p: Partial<InspectReport>) => update((r = { ...r, ...p }));
  const step = async (name: string, run: () => Promise<void>) => {
    set({ pending: [...r.pending, name] });
    try {
      await run();
    } catch (e) {
      set({ errors: [...r.errors, `${name} did not finish. ${(e as Error).message}`] });
    } finally {
      set({ pending: r.pending.filter((p) => p !== name) });
    }
  };
  /** The watched stories first (in this browser), and published fact-checks and the web alongside. */
  const checkText = (text: string, field: Field) =>
    Promise.all([
      step("Comparing with the stories Echelon is watching", async () => {
        const answer = await lookUp(text, (t) => getEngine().lookup(t));
        set({ watched: { ...r.watched, [FROM[field]]: answer } });
      }),
      step(NAME[field], async () => set({ [field]: await post<TextInspection>("/api/inspect/text", { text: text.slice(0, 4000) }) })),
    ]).then(() => {});
  return { now: () => r, set, step, checkText };
}

/** Runs the checks again on the image's words, after the person corrected or typed them. */
export async function checkWords(report: InspectReport, words: string, update: (r: InspectReport) => void) {
  const { set, checkText } = runner({ ...report, errors: [] }, update);
  set({ ocr: { status: "ok", text: words, confidence: 100, edited: true }, written: undefined, watched: { ...report.watched, image: undefined } });
  await checkText(words, "written");
}

/** Compares by meaning too, which downloads the meaning model the first time. */
export async function compareMeaning(report: InspectReport, from: WordsFrom, words: string, update: (r: InspectReport) => void) {
  const { set, step, now } = runner({ ...report, errors: [] }, update);
  await step("Comparing the meaning (one download, about 110 MB)", async () => {
    const answer = await lookUp(words, (t) => getEngine().lookup(t, true));
    set({ watched: { ...now().watched, [from]: answer } });
  });
}

export async function inspect(input: { text: string; file: File | null }, update: (r: InspectReport) => void): Promise<InspectReport> {
  const kind = input.file ? (input.file.type.startsWith("video/") ? "video" : "image") : null;
  const { now, set, step, checkText } = runner({
    id: `I-${Date.now().toString(36)}`,
    startedAt: Date.now(),
    input: { text: input.text, fileName: input.file?.name ?? null, fileType: kind, preview: input.file ? URL.createObjectURL(input.file) : null, duration: null },
    pending: [],
    errors: [],
  }, update);

  const jobs: Promise<void>[] = [];
  if (input.text.trim()) jobs.push(checkText(input.text.trim(), "text"));

  if (kind === "image") {
    const file = input.file!;
    jobs.push(
      step("Reading the words in the image", async () => {
        const ocr = await readWords(file);
        set({ ocr });
        if (ocr.status === "ok") await checkText(ocr.text, "written");
      }),
    );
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
        if (seconds > VIDEO_LIMITS.seconds) throw new Error(`The video is ${Math.round(seconds)} seconds long; the limit is 60.`);
        const v = await readVideo(file);
        set({ input: { ...now().input, duration: v.duration }, keyframes: v.frames.map((f, i) => ({ t: i, src: URL.createObjectURL(f) })) });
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
  return now();
}
