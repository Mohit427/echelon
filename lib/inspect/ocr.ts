/**
 * Reads the words in an image, in the browser, on the page or in a worker (Tesseract, English and Hindi, files served by this
 * site: scripts/copy-ocr.mjs). The picture goes nowhere for this. It misreads small or stylised text, so the
 * words are always shown for the person to correct, and a failed read is reported, never passed off as "no words".
 */
import type { Worker } from "tesseract.js";

export interface OcrReading {
  /** empty: it ran and found no words. failed: it could not run, so any words are unread. */
  status: "ok" | "empty" | "failed";
  text: string;
  /** 0 to 100, the reader's own average over the words kept. */
  confidence: number;
  /** The person corrected or retyped the words. */
  edited?: boolean;
}

const WORD = 45;
const TIMEOUT = 60_000;
/** One reader for uploads; a feed with many pictures uses a few side by side, one per lane. */
const readers = new Map<number, Promise<Worker>>();

function reader(lane: number): Promise<Worker> {
  const have = readers.get(lane);
  if (have) return have;
  const starting = (async () => {
    const { createWorker } = await import("tesseract.js");
    const base = `${globalThis.location.origin}/ocr`;
    // 1: the neural reader only, which is all the served files contain.
    return createWorker(["eng", "hin"], 1, { workerPath: `${base}/worker.min.js`, corePath: base, langPath: base, workerBlobURL: false, errorHandler: () => {} });
  })();
  readers.set(lane, starting);
  starting.catch(() => readers.delete(lane));
  return starting;
}

/** Screenshots read best with letters about 30 px tall: small images are enlarged, huge ones reduced. */
async function prepare(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const long = Math.max(bmp.width, bmp.height);
  const scale = long < 1400 ? Math.min(2.5, 2000 / long) : long > 3200 ? 3200 / long : 1;
  const c = new OffscreenCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale));
  const g = c.getContext("2d")!;
  // Transparent areas would turn black and hide dark text.
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.convertToBlob({ type: "image/png" });
}

export interface ReadLine {
  words: { text: string; confidence: number }[];
}

/** Keeps the lines that read as words, paragraph by paragraph; specks and icons come back as low-confidence scraps. */
export function cleanWords(paragraphs: ReadLine[][]): { text: string; confidence: number } {
  const kept: number[] = [];
  const text = paragraphs
    .map((lines) =>
      lines
        .map((l) => {
          const words = l.words.filter((w) => w.confidence >= WORD && /[\p{L}\p{N}]/u.test(w.text));
          if (!words.some((w) => (w.text.match(/\p{L}/gu)?.length ?? 0) >= 3)) return "";
          kept.push(...words.map((w) => w.confidence));
          return words.map((w) => w.text).join(" ");
        })
        .filter(Boolean)
        .join("\n"),
    )
    .filter(Boolean)
    .join("\n\n");
  return { text, confidence: kept.length ? kept.reduce((a, b) => a + b, 0) / kept.length : 0 };
}

export async function readWords(file: Blob, lane = 0): Promise<OcrReading> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const run = (async () => {
      const [worker, picture] = await Promise.all([reader(lane), prepare(file)]);
      const { data } = await worker.recognize(picture, {}, { text: false, blocks: true });
      const { text, confidence } = cleanWords((data.blocks ?? []).flatMap((b) => b.paragraphs.map((p) => p.lines)));
      // Two stray words on a photo (a shop sign) are not a message, but they are still shown.
      return { status: text ? "ok" : "empty", text, confidence } as OcrReading;
    })();
    const late = new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error("too slow")), TIMEOUT)));
    return await Promise.race([run, late]);
  } catch {
    return { status: "failed", text: "", confidence: 0 };
  } finally {
    clearTimeout(timer);
  }
}
