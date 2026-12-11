/**
 * Trains the feed judge on the dev feed and chooses its abstain band on the validation feed.
 *
 *   npm run eval -- --feed dev --rows --weights seed          (rows from dev)
 *   npm run eval -- --feed validation --rows --weights seed   (rows from validation)
 *   npx tsx scripts/train-judge-feed.ts
 *
 * Rows are the judge's evidence features at every check of every story as it grew, labelled
 * with the share of what the story held at that moment that was fake or misleading (answer key).
 * Each planted story weighs the same however many checks it produced.
 *
 * Model: the seed judge's model (scripts/train-judge.ts): logistic regression with L2 shrinkage
 * and sign constraints. Features no feed check produces keep the seed's weights.
 * Honest number: leave one planted story out (train on the other 18, score the held-out one).
 * The abstain band is chosen afterwards on validation (npm run eval -- --feed validation --choose-band).
 * Writes engine/judge/weights.feed.json and data/judge-feed-calibration.json.
 */
import fs from "node:fs";
import path from "node:path";
import { featuresFor, JUDGE, type JudgeFeatures, type JudgeWeights } from "../engine/judge/judge";
import { ROOT } from "./lib/pipeline";

export type Row = { story: string | null; nid: string; t: number; n: number; y: number; x: JudgeFeatures; w?: number };
export const read = (feed: string) => JSON.parse(fs.readFileSync(path.join(ROOT, "data/.cache", `judge-rows-${feed}.json`), "utf8")) as { endT: number; rows: Row[] };

export const KEYS = Object.keys(JUDGE.weights).concat(["contradiction_false", "contradiction_true", "image_text_changed", "c2pa_ai"]).filter((k, i, a) => a.indexOf(k) === i) as (keyof JudgeFeatures)[];
const NEGATIVE = new Set(["fact_check_true", "reputation_good", "contradiction_true"]);

/**
 * A signal the seed judge never had starts from the weight of the closest kind of evidence it did
 * learn, so a kind of fake that training never showed still counts (robustness to unseen fakes).
 */
export const PRIOR_FROM: Record<string, string> = {
  image_text_changed: "image_edit",
  contradiction_false: "fact_check_false",
  contradiction_true: "fact_check_true",
  c2pa_ai: "ai_image",
};
export function priorWeight(k: string): number {
  const seed = JUDGE.weights as Record<string, number>;
  return seed[k] ?? seed[PRIOR_FROM[k]] ?? 0;
}

export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

/** Weighted L2 logistic regression by Newton's method; a weight with the wrong sign is pinned at zero and the rest refit. */
export function fit(rows: Row[], keys: (keyof JudgeFeatures)[], offset: (r: Row) => number, l2 = 0.003) {
  const W = rows.reduce((s, r) => s + r.w!, 0);
  let free = keys.map((_, j) => j);
  let w = new Array(keys.length).fill(0);
  let b = 0;
  for (let round = 0; round <= keys.length; round++) {
    w = new Array(keys.length).fill(0);
    b = 0;
    const d = free.length + 1;
    for (let it = 0; it < 80; it++) {
      const g = new Array(d).fill(0);
      const H = Array.from({ length: d }, () => new Array(d).fill(0));
      for (const r of rows) {
        const v = [...free.map((j) => r.x[keys[j]]), 1];
        let z = b + offset(r);
        free.forEach((j, a) => (z += w[j] * v[a]));
        const q = sigmoid(z);
        const gr = ((q - r.y) * r.w!) / W;
        const hr = (q * (1 - q) * r.w!) / W;
        for (let a = 0; a < d; a++) {
          g[a] += gr * v[a];
          for (let c = 0; c < d; c++) H[a][c] += hr * v[a] * v[c];
        }
      }
      free.forEach((j, a) => {
        g[a] += l2 * w[j];
        H[a][a] += l2;
      });
      H[d - 1][d - 1] += 1e-9;
      const step = solve(H, g);
      free.forEach((j, a) => (w[j] -= step[a]));
      b -= step[d - 1];
      if (Math.max(...step.map(Math.abs)) < 1e-7) break;
    }
    const bad = free.filter((j) => w[j] * (NEGATIVE.has(keys[j]) ? -1 : 1) < 0);
    if (!bad.length) break;
    free = free.filter((j) => !bad.includes(j));
  }
  return { w: Object.fromEntries(keys.map((k, j) => [k, Math.round(w[j] * 1000) / 1000])) as Record<string, number>, b: Math.round(b * 10000) / 10000 };
}

export function weigh(rows: Row[]) {
  const per = new Map<string, number>();
  for (const r of rows) per.set(r.story ?? `noise:${r.nid}`, (per.get(r.story ?? `noise:${r.nid}`) ?? 0) + 1);
  for (const r of rows) r.w = 1 / per.get(r.story ?? `noise:${r.nid}`)!;
}

function ece(rows: Row[], p: number[]) {
  const W = rows.reduce((s, r) => s + r.w!, 0);
  const bins = Array.from({ length: 10 }, () => ({ w: 0, p: 0, y: 0 }));
  rows.forEach((r, i) => {
    const b = bins[Math.min(9, Math.floor(p[i] * 10))];
    b.w += r.w!;
    b.p += r.w! * p[i];
    b.y += r.w! * r.y;
  });
  return bins.reduce((s, b) => s + (b.w ? (b.w / W) * Math.abs(b.p / b.w - b.y / b.w) : 0), 0);
}

export const RULES: JudgeWeights["rules"] = { editVoidsReputation: true };

async function main() {
  const dev = read("dev").rows;
  for (const r of dev) r.x = featuresFor(r.x, { rules: RULES } as JudgeWeights);
  weigh(dev);
  // Features that never fire in any feed check keep the seed's weights (as a fixed offset).
  const fires = (k: keyof JudgeFeatures) => dev.some((r) => r.x[k] > 0);
  const trained = KEYS.filter(fires);
  const kept = KEYS.filter((k) => !fires(k));
  const offset = (r: Row) => kept.reduce((z, k) => z + priorWeight(k) * r.x[k], 0);
  const predict = (m: { w: Record<string, number>; b: number }, r: Row) => sigmoid(m.b + offset(r) + trained.reduce((z, k) => z + m.w[k] * r.x[k], 0));

  // Leave one planted story out.
  const stories = [...new Set(dev.map((r) => r.story).filter(Boolean))] as string[];
  const held: number[] = new Array(dev.length);
  for (const s of stories) {
    const m = fit(dev.filter((r) => r.story !== s), trained, offset);
    dev.forEach((r, i) => r.story === s && (held[i] = predict(m, r)));
  }
  const final = fit(dev, trained, offset);
  dev.forEach((r, i) => held[i] === undefined && (held[i] = predict(final, r)));
  const W = dev.reduce((s, r) => s + r.w!, 0);
  const brier = dev.reduce((s, r, i) => s + r.w! * (held[i] - r.y) ** 2, 0) / W;
  const devEce = ece(dev, held);
  console.log(`dev, leave one story out: Brier ${brier.toFixed(3)}, ECE ${devEce.toFixed(3)} over ${dev.length} checks of ${stories.length} stories`);
  console.log("weights:", final.w, "bias", final.b);

  // The band is chosen afterwards on validation by the eval itself (npm run eval -- --feed validation --choose-band),
  // with its own item scoring; until then the seed's band stands.
  const lo = JUDGE.abstainBand[0];
  const hi = JUDGE.abstainBand[1];
  const out = {
    placeholder: false,
    version: "judge-feed-dev-2026-12-10",
    note: "Trained by scripts/train-judge-feed.ts on the dev feed; abstain band chosen on validation. The seed keeps engine/judge/weights.json.",
    trainedOn: { feed: "dev", checks: dev.length, stories: stories.length },
    untrained: kept,
    bias: final.b,
    weights: { ...Object.fromEntries(kept.map((k) => [k, priorWeight(k)])), ...final.w },
    abstainBand: [Math.round(lo * 100) / 100, Math.round(hi * 100) / 100],
    mechanismFloor: JUDGE.mechanismFloor,
    rules: RULES,
  };
  fs.writeFileSync(path.join(ROOT, "engine/judge/weights.feed.json"), JSON.stringify(out, null, 2) + "\n");
  fs.writeFileSync(path.join(ROOT, "data/judge-feed-calibration.json"), JSON.stringify({ version: out.version, leaveOneStoryOut: { brier, ece: devEce, checks: dev.length, stories: stories.length } }, null, 1) + "\n");
  console.log("Wrote engine/judge/weights.feed.json and data/judge-feed-calibration.json");
}

// Run only when called directly (scripts/robustness.ts imports the helpers).
if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/train-judge-feed.ts")) main();
