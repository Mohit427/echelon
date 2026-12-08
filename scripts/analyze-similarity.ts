/** Diagnostics: e5 cosine distribution within stories, across stories, and story vs noise. */
import { dequantizeRow } from "../engine/util/quant";
import { loadSeedData } from "./lib/load";
const { seed, features, embeddings, truth } = loadSeedData();
const vec = new Map(features.order.map((id, i) => [id, dequantizeRow(embeddings, i, features.dim, features.scale)]));
const cos = (a: Float32Array, b: Float32Array) => a.reduce((s, x, i) => s + x * b[i], 0);
const q = (xs: number[], p: number) => xs.sort((a, b) => a - b)[Math.floor(p * (xs.length - 1))];
const within: number[] = [], across: number[] = [], noise: number[] = [], crossLang: number[] = [];
const ids = seed.posts.map((p) => p.id);
const lang = new Map(seed.posts.map((p) => [p.id, p.lang]));
for (let i = 0; i < ids.length; i += 3) for (let j = i + 1; j < ids.length; j += 7) {
  const a = truth.storyOf[ids[i]], b = truth.storyOf[ids[j]];
  const c = cos(vec.get(ids[i])!, vec.get(ids[j])!);
  if (a && b && a === b) { within.push(c); if (lang.get(ids[i]) !== lang.get(ids[j])) crossLang.push(c); }
  else if (a && b) across.push(c); else if (a || b) noise.push(c);
}
for (const [name, xs] of Object.entries({ within, crossLang, across, noise }))
  console.log(name.padEnd(10), "n", String(xs.length).padStart(6), " p5", q(xs, 0.05).toFixed(3), " p25", q(xs, 0.25).toFixed(3), " p50", q(xs, 0.5).toFixed(3), " p95", q(xs, 0.95).toFixed(3), " p99", q(xs, 0.99).toFixed(3));
