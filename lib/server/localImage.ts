/**
 * The second AI-image detector: Community Forensics (Aug 2026 fine-tune, MIT, 44 MB ONNX), run on this
 * server's own CPU, so it needs no key and no quota. The model is in models/ai-image; scores: docs/eval/ai-image-second-detector.md.
 * Without the model file it is left out of the report.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { Score } from "@/lib/inspect/types";

/** The model card's preprocessing and calibration (config.json next to the weights). */
const EDGE = 440;
const SIDE = 384;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
const INTERCEPT = -0.7403357915937764;

const FILE = process.env.ECHELON_AI_IMAGE_MODEL ?? path.join(process.cwd(), "models", "ai-image", "community_forensics_frontier_fp16.onnx");

type Session = import("onnxruntime-node").InferenceSession;
let session: Promise<Session> | null = null;

/** The probability that a picture is AI-made; undefined when the model is not on this machine. */
export async function localAiImage(image: Blob): Promise<Score | undefined> {
  if (!(await fs.stat(/* turbopackIgnore: true */ FILE).catch(() => null))) return undefined;
  try {
    const [ort, { default: sharp }] = await Promise.all([import("onnxruntime-node"), import("sharp")]);
    session ??= ort.InferenceSession.create(FILE).catch((e) => {
      session = null;
      throw e;
    });
    const s = await session;
    // Upright first, so the short edge is the one a person sees.
    const { data: rgb, info } = await sharp(Buffer.from(await image.arrayBuffer())).rotate().flatten({ background: "#fff" }).toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const k = EDGE / Math.min(info.width, info.height);
    const [w, h] = [Math.max(SIDE, Math.round(info.width * k)), Math.max(SIDE, Math.round(info.height * k))];
    const px = await sharp(rgb, { raw: { width: info.width, height: info.height, channels: 3 } })
      .resize(w, h, { fit: "fill", kernel: "cubic" })
      .extract({ left: Math.floor((w - SIDE) / 2), top: Math.floor((h - SIDE) / 2), width: SIDE, height: SIDE })
      .raw()
      .toBuffer();
    const n = SIDE * SIDE;
    const x = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (px[i * 3 + c] / 255 - MEAN[c]) / STD[c];
    const out = await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", x, [1, 3, SIDE, SIDE]) });
    const z = Number((out[s.outputNames[0]].data as Float32Array)[0]);
    return { status: "ok", score: 1 / (1 + Math.exp(-(z + INTERCEPT))), note: null };
  } catch (e) {
    return { status: "not_checked", score: null, note: "The second image detector (Community Forensics) did not run this time." };
  }
}
