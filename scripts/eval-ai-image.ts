/**
 * Measures the in-browser AI-image detector on a public benchmark before it may count as evidence.
 *
 *   npx tsx scripts/eval-ai-image.ts            (400 images)
 *   npx tsx scripts/eval-ai-image.ts --n 800
 *
 * Detector: onnx-community/SMOGY-Ai-images-detector-ONNX, the 8-bit file the browser loads
 * (Swin, CC BY-NC 4.0). Test images: a sample of the validation split of
 * TheKernel01/Tiny-GenImage (CC BY-NC-SA 4.0): real photos and images from 8 generators
 * (ADM, BigGAN, GLIDE, Midjourney, SD 1.4, SD 1.5, VQDM, Wukong). Images are cached in
 * data/.cache/genimage (gitignored, never deployed). Writes data/ai-image-eval.json.
 */
import fs from "node:fs";
import path from "node:path";
import { pipeline, RawImage } from "@huggingface/transformers";
import { ROOT } from "./lib/load";

export const AI_IMAGE_MODEL = "onnx-community/SMOGY-Ai-images-detector-ONNX";
const DATASET = "TheKernel01/Tiny-GenImage";
const GENERATORS = ["Real", "ADM", "BigGAN", "GLIDE", "Midjourney", "SD14", "SD15", "VQDM", "Wukong"];
const arg = (k: string, d: number) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? Number(process.argv[i + 1]) : d;
};
const N = arg("--n", 400);
const CACHE = path.join(ROOT, "data/.cache/genimage");

interface Item {
  file: string;
  fake: boolean;
  generator: string;
}

async function sample(): Promise<Item[]> {
  fs.mkdirSync(CACHE, { recursive: true });
  const index = path.join(CACHE, `index-${N}.json`);
  if (fs.existsSync(index)) return JSON.parse(fs.readFileSync(index, "utf8"));
  const total = 7000;
  const chunks = Math.ceil(N / 40);
  const items: Item[] = [];
  for (let c = 0; c < chunks; c++) {
    const offset = Math.floor((c * total) / chunks);
    const res = await fetch(`https://datasets-server.huggingface.co/rows?${new URLSearchParams({ dataset: DATASET, config: "default", split: "validation", offset: String(offset), length: "40" })}`);
    const j = (await res.json()) as { rows: { row_idx: number; row: { image: { src: string }; label: number; generator: number } }[] };
    for (const r of j.rows) {
      const file = path.join(CACHE, `${r.row_idx}.jpg`);
      if (!fs.existsSync(file)) {
        const img = await fetch(r.row.image.src);
        if (!img.ok) continue;
        fs.writeFileSync(file, Buffer.from(await img.arrayBuffer()));
      }
      items.push({ file, fake: r.row.label === 1, generator: GENERATORS[r.row.generator] });
    }
    process.stdout.write(`\r  fetched ${items.length} images`);
  }
  console.log();
  fs.writeFileSync(index, JSON.stringify(items));
  return items;
}

async function main() {
  const items = await sample();
  const clf = (await pipeline("image-classification", AI_IMAGE_MODEL, { dtype: "q8" })) as unknown as (img: RawImage, o: object) => Promise<{ label: string; score: number }[]>;
  const rows: { generator: string; fake: boolean; pAi: number }[] = [];
  const t0 = Date.now();
  for (const [i, it] of items.entries()) {
    const out = await clf(await RawImage.read(it.file), { top_k: 2 });
    const pAi = out.find((o) => o.label === "artificial")?.score ?? 0;
    rows.push({ generator: it.generator, fake: it.fake, pAi });
    if (i % 20 === 0) process.stdout.write(`\r  scored ${i + 1}/${items.length}`);
  }
  const ms = (Date.now() - t0) / items.length;
  console.log(`\n${items.length} images, ${ms.toFixed(0)} ms each`);

  const at = (thr: number) => {
    const tp = rows.filter((r) => r.fake && r.pAi >= thr).length;
    const fp = rows.filter((r) => !r.fake && r.pAi >= thr).length;
    const pos = rows.filter((r) => r.fake).length;
    const neg = rows.length - pos;
    return { threshold: thr, caught: tp / pos, falseAlarms: fp / neg, accuracy: (tp + neg - fp) / rows.length };
  };
  const thresholds = [0.5, 0.7, 0.8, 0.9, 0.95].map(at);
  const byGenerator = GENERATORS.map((g) => {
    const rs = rows.filter((r) => r.generator === g);
    return { generator: g, images: rs.length, flaggedAt50: rs.filter((r) => r.pAi >= 0.5).length / (rs.length || 1), flaggedAt90: rs.filter((r) => r.pAi >= 0.9).length / (rs.length || 1) };
  }).filter((g) => g.images);
  // Calibration of the raw score: in bins, how often images scored there really were AI-made.
  const bins = [0, 0.1, 0.3, 0.5, 0.7, 0.9, 0.97, 1.01].slice(0, -1).map((lo, i, a) => {
    const hi = [0.1, 0.3, 0.5, 0.7, 0.9, 0.97, 1.01][i];
    const rs = rows.filter((r) => r.pAi >= lo && r.pAi < hi);
    return { lo, hi: Math.min(1, hi), images: rs.length, aiShare: rs.length ? rs.filter((r) => r.fake).length / rs.length : null };
  });
  for (const t of thresholds) console.log(`at ${t.threshold}: caught ${(t.caught * 100).toFixed(1)}% of AI images, false alarms on ${(t.falseAlarms * 100).toFixed(1)}% of real photos`);
  for (const g of byGenerator) console.log(`  ${g.generator.padEnd(11)} ${String(g.images).padStart(4)}  flagged ${(g.flaggedAt50 * 100).toFixed(0).padStart(3)}% at 0.5, ${(g.flaggedAt90 * 100).toFixed(0).padStart(3)}% at 0.9`);
  for (const b of bins) console.log(`  score ${b.lo.toFixed(2)}-${b.hi.toFixed(2)}: ${b.images} images, ${b.aiShare === null ? "-" : `${(b.aiShare * 100).toFixed(0)}% AI-made`}`);
  fs.writeFileSync(
    path.join(ROOT, "data/ai-image-eval.json"),
    JSON.stringify({ model: AI_IMAGE_MODEL, file: "onnx/model_quantized.onnx", dataset: `${DATASET} (validation sample)`, images: rows.length, msPerImage: Math.round(ms), thresholds, byGenerator, bins }, null, 1),
  );
}
main();
