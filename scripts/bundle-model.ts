/**
 * Puts the meaning model (multilingual-e5-small, q8) inside the app, so a laptop running Echelon
 * needs no internet: `npx tsx scripts/bundle-model.ts`.
 *
 * Copies the files from the copy transformers.js already keeps in node_modules, and the
 * browser's ONNX runtime engine from node_modules/onnxruntime-web (nothing is downloaded), to
 * public/models/, where the browser worker (workers/embed.ts) and the Node
 * scripts (scripts/lib/pipeline.ts) look first. public/models/ is kept out of git (the model is
 * over GitHub's 100 MB file limit) and out of Vercel uploads; the live site downloads the model
 * from Hugging Face as before.
 *
 *   --check   load the bundled copy with remote downloads switched off, and embed one sentence
 */
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./lib/pipeline";

export const MODEL = "Xenova/multilingual-e5-small";
const FILES = ["config.json", "tokenizer.json", "tokenizer_config.json", "onnx/model_quantized.onnx"];
const from = path.join(ROOT, "node_modules/@huggingface/transformers/.cache", MODEL);
const to = path.join(ROOT, "public/models", MODEL);
// The browser's ONNX runtime fetches its engine from a CDN unless it is told where a copy is.
const ORT = ["ort-wasm-simd-threaded.asyncify.mjs", "ort-wasm-simd-threaded.asyncify.wasm"];
const ortFrom = path.join(ROOT, "node_modules/onnxruntime-web/dist");
const ortTo = path.join(ROOT, "public/models/ort");

async function check() {
  const { pipeline, env } = await import("@huggingface/transformers");
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = path.join(ROOT, "public/models") + path.sep;
  const t0 = Date.now();
  const p = await pipeline("feature-extraction", MODEL, { dtype: "q8" });
  const out = await p("query: Velmora Metro is closed today", { pooling: "mean", normalize: true });
  console.log(`Loaded from public/models with downloads switched off: ${out.data.length} numbers per sentence, in ${Date.now() - t0} ms.`);
}

async function main() {
  if (process.argv.includes("--check")) return check();
  const missing = [...FILES.filter((f) => !fs.existsSync(path.join(from, f))), ...ORT.filter((f) => !fs.existsSync(path.join(ortFrom, f)))];
  if (missing.length) {
    console.error(`The model is not in node_modules yet (missing ${missing.join(", ")}). Run any script that uses it once with internet (e.g. npm run eval -- --feed dev), then run this again.`);
    process.exit(1);
  }
  let bytes = 0;
  for (const f of FILES) {
    const dst = path.join(to, f);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(from, f), dst);
    bytes += fs.statSync(dst).size;
  }
  fs.mkdirSync(ortTo, { recursive: true });
  for (const f of ORT) {
    fs.copyFileSync(path.join(ortFrom, f), path.join(ortTo, f));
    bytes += fs.statSync(path.join(ortTo, f)).size;
  }
  console.log(`Copied ${FILES.length + ORT.length} files (${(bytes / 1e6).toFixed(0)} MB) to ${path.relative(ROOT, to)}. Check it with: npx tsx scripts/bundle-model.ts --check`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
