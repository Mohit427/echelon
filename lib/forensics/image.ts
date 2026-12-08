/**
 * Image work that needs a canvas: upload fingerprints and error level analysis.
 * Runs in the Web Worker on OffscreenCanvas; never on the main thread.
 */
import { cropVariantHashes, dhash64, phash64, rgbaToGray, trimUniformBorders } from "@/engine/fingerprint";
import type { ImageFeature } from "@/engine/narratives/features";
import type { ElaResult } from "@/engine/agents/types";

const MAX_SIDE = 1024;

async function draw(source: Blob, maxSide = MAX_SIDE) {
  const bmp = await createImageBitmap(source);
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k));
  const h = Math.max(1, Math.round(bmp.height * k));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return { canvas, ctx, w, h };
}

export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The same fingerprints the precompute step makes for seed images. */
export async function imageFeatures(blob: Blob, mediaId: string): Promise<ImageFeature & { width: number; height: number }> {
  const sha256 = await sha256Hex(await blob.arrayBuffer());
  const { ctx, w, h } = await draw(blob);
  const gray = trimUniformBorders(rgbaToGray(ctx.getImageData(0, 0, w, h).data, w, h));
  return {
    mediaId,
    sha256,
    phash: phash64(gray),
    dhash: dhash64(gray),
    variants: cropVariantHashes(gray),
    aspect: gray.width / gray.height,
    width: w,
    height: h,
  };
}

async function toDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(bin)}`;
}

const BLOCK = 8;

/**
 * Error level analysis: re-save the image as JPEG and measure, per 8x8 block,
 * how much it changes. Edited regions often re-compress differently.
 */
export async function errorLevel(blob: Blob, quality = 0.9): Promise<ElaResult> {
  const { canvas, ctx, w, h } = await draw(blob, 768);
  const a = ctx.getImageData(0, 0, w, h).data;
  const resaved = await canvas.convertToBlob({ type: "image/jpeg", quality });
  const { ctx: ctx2 } = await draw(resaved, 768);
  const b = ctx2.getImageData(0, 0, w, h).data;
  const bw = Math.ceil(w / BLOCK);
  const bh = Math.ceil(h / BLOCK);
  const err = new Float32Array(bw * bh);
  const cnt = new Uint16Array(bw * bh);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      const k = ((y / BLOCK) | 0) * bw + ((x / BLOCK) | 0);
      err[k] += d;
      cnt[k]++;
    }
  for (let k = 0; k < err.length; k++) err[k] /= cnt[k];
  const sorted = Array.from(err).sort((p, q) => p - q);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  const median = Math.max(0.5, at(0.5));
  const ratio = at(0.95) / median;
  const top = Math.max(1, at(0.99));

  // Heatmap: one pixel per block, red with opacity by error, scaled up by the browser.
  const heat = new OffscreenCanvas(bw, bh);
  const hctx = heat.getContext("2d")!;
  const img = hctx.createImageData(bw, bh);
  for (let k = 0; k < err.length; k++) {
    const v = Math.min(1, err[k] / top);
    img.data[k * 4] = 255;
    img.data[k * 4 + 1] = Math.round(59 + 120 * (1 - v));
    img.data[k * 4 + 2] = 59;
    img.data[k * 4 + 3] = Math.round(235 * v * v);
  }
  hctx.putImageData(img, 0, 0);
  return { ratio, heatmap: await toDataUrl(await heat.convertToBlob({ type: "image/png" })) };
}
