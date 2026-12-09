/**
 * Trains the judge's weights and measures how well its probabilities are calibrated.
 *
 *   npx tsx scripts/train-judge.ts            (24 simulated mornings)
 *   npx tsx scripts/train-judge.ts --seeds 8  (quicker)
 *
 * Data: the simulator generates many mornings from different random seeds. In each,
 * the engine clusters the feed and every story is checked again and again as it grows
 * (every 5 simulated minutes, from its 3rd post), exactly as the timeline replay does.
 * Each check is one row: the judge's evidence features, labelled with the story's
 * ground truth (misleading or not). Early checks see little evidence, late ones a lot,
 * so the rows span the range of confidence the judge must express.
 *
 * Model: logistic regression with L2 shrinkage and sign constraints (evidence that
 * argues a story is false may only raise the probability, and the reverse), each story
 * instance weighted equally however many checks it produced.
 *
 * Honest evaluation: leave one story out. The 17 stories are templates repeated across
 * mornings, so testing on a new morning of a story seen in training would flatter the
 * model. Instead each story is held out in turn, the model is trained on the other 16,
 * and is scored only on the held-out story's rows.
 *
 * Writes engine/judge/weights.json (used by the judge) and data/judge-calibration.json
 * (shown on the landing page).
 */
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "@huggingface/transformers";
import { buildJourney } from "@/engine/lineage/journey";
import { buildLineage } from "@/engine/lineage/tree";
import { features as judgeFeatures, type JudgeFeatures } from "@/engine/judge/judge";
import { simhash64, toHex64 } from "@/engine/fingerprint";
import { EntityLinker } from "@/engine/narratives/entities";
import { verifyStory } from "@/engine/router/router";
import { EchelonEngine, type FeaturesData } from "@/engine/runtime/engine";
import { quantizeInt8 } from "@/engine/util/quant";
import type { MediaManifest } from "@/simulator/assets";
import { generateSeed } from "@/simulator/generate";
import { GAZETTEER } from "@/simulator/world";
// The shipped morning (scripts/generate-seed.ts SEED; importing that script would rewrite the seed).
const SEED = 20271;
import PLACEHOLDER from "../engine/judge/weights.placeholder.json";
import { ROOT } from "./lib/load";

const arg = (k: string, d: number) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? Number(process.argv[i + 1]) : d;
};
const N_SEEDS = arg("--seeds", 24);
const STEP_MS = 5 * 60_000;
const KEYS: (keyof JudgeFeatures)[] = ["coordination", "archive_match", "fact_check_false", "fact_check_true", "date_changed", "image_edit", "error_level", "reputation_good", "new_accounts", "ai_image"];
// Evidence for "true" may only lower the probability; everything else may only raise it.
const SIGN: Record<string, 1 | -1> = Object.fromEntries(KEYS.map((k) => [k, k === "fact_check_true" || k === "reputation_good" ? -1 : 1]));
// Features no check in Node produces (error level analysis needs a browser canvas; the AI-image
// detector is not built yet). They keep their hand-set weights and are reported as untrained.
const UNTRAINED: (keyof JudgeFeatures)[] = ["error_level", "ai_image"];
const TRAINED = KEYS.filter((k) => !UNTRAINED.includes(k));

interface Row {
  seed: number;
  story: string;
  label: string;
  y: 0 | 1;
  x: number[];
  w: number;
  final: boolean;
}

/* ───────────── Meaning vectors, cached across runs by text ───────────── */

const CACHE = path.join(ROOT, "data/.cache");
const CACHE_TEXTS = path.join(CACHE, "embed-texts.json");
const CACHE_VECS = path.join(CACHE, "embed-vecs.bin");
const DIM = 384;

function loadCache(): Map<string, Float32Array> {
  const m = new Map<string, Float32Array>();
  if (!fs.existsSync(CACHE_TEXTS)) return m;
  const texts: string[] = JSON.parse(fs.readFileSync(CACHE_TEXTS, "utf8"));
  const buf = fs.readFileSync(CACHE_VECS);
  const all = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  texts.forEach((t, i) => m.set(t, all.slice(i * DIM, (i + 1) * DIM)));
  return m;
}
function saveCache(m: Map<string, Float32Array>) {
  fs.mkdirSync(CACHE, { recursive: true });
  const texts = [...m.keys()];
  const all = new Float32Array(texts.length * DIM);
  texts.forEach((t, i) => all.set(m.get(t)!, i * DIM));
  fs.writeFileSync(CACHE_TEXTS, JSON.stringify(texts));
  fs.writeFileSync(CACHE_VECS, Buffer.from(all.buffer));
}

/* ───────────── Logistic regression ───────────── */

function sigmoid(z: number) {
  return 1 / (1 + Math.exp(-z));
}

/** Solves a small linear system by Gaussian elimination with partial pivoting. */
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

/**
 * Weighted, L2-shrunk logistic regression by Newton's method. Sign constraints by
 * active set: a weight that wants the wrong sign is pinned at zero and the rest refit.
 */
function fit(rows: Row[], idx: number[], l2 = 0.0003) {
  const W = rows.reduce((s, r) => s + r.w, 0);
  let free = idx.map((_, j) => j);
  let w = new Array(idx.length).fill(0);
  let b = 0;
  for (let round = 0; round < idx.length + 1; round++) {
    w = new Array(idx.length).fill(0);
    b = 0;
    const d = free.length + 1; // bias last
    for (let it = 0; it < 60; it++) {
      const g = new Array(d).fill(0);
      const H = Array.from({ length: d }, () => new Array(d).fill(0));
      for (const r of rows) {
        const v = [...free.map((j) => r.x[idx[j]]), 1];
        let z = b;
        free.forEach((j, a) => (z += w[j] * v[a]));
        const q = sigmoid(z);
        const gr = ((q - r.y) * r.w) / W;
        const hr = (q * (1 - q) * r.w) / W;
        for (let a = 0; a < d; a++) {
          g[a] += gr * v[a];
          for (let c = 0; c < d; c++) H[a][c] += hr * v[a] * v[c];
        }
      }
      // Shrink the weights (not the bias) toward zero.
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
    const bad = free.filter((j) => w[j] * SIGN[KEYS[idx[j]]] < 0);
    if (!bad.length) break;
    free = free.filter((j) => !bad.includes(j));
  }
  return { w, b };
}

const predict = (m: { w: number[]; b: number }, idx: number[], x: number[]) => sigmoid(m.b + idx.reduce((z, k, j) => z + m.w[j] * x[k], 0));

function score(rows: Row[], p: number[]) {
  const W = rows.reduce((s, r) => s + r.w, 0);
  let brier = 0;
  let logloss = 0;
  rows.forEach((r, i) => {
    const q = Math.min(1 - 1e-6, Math.max(1e-6, p[i]));
    brier += r.w * (q - r.y) ** 2;
    logloss += -r.w * (r.y * Math.log(q) + (1 - r.y) * Math.log(1 - q));
  });
  // Reliability: 10 equal-width bins of predicted probability, weighted.
  const bins = Array.from({ length: 10 }, (_, k) => ({ lo: k / 10, hi: (k + 1) / 10, w: 0, pSum: 0, ySum: 0 }));
  rows.forEach((r, i) => {
    const b = bins[Math.min(9, Math.floor(p[i] * 10))];
    b.w += r.w;
    b.pSum += r.w * p[i];
    b.ySum += r.w * r.y;
  });
  const ece = bins.reduce((s, b) => s + (b.w ? (b.w / W) * Math.abs(b.pSum / b.w - b.ySum / b.w) : 0), 0);
  return {
    brier: brier / W,
    logloss: logloss / W,
    ece,
    bins: bins.filter((b) => b.w > 0).map((b) => ({ lo: b.lo, hi: b.hi, predicted: b.pSum / b.w, observed: b.ySum / b.w, share: b.w / W })),
  };
}

/** Verdict-level outcome of the final check of each story, given its probability. */
function decide(p: number, band: number[]) {
  return p >= band[1] ? "misleading" : p <= band[0] ? "authentic" : "abstain";
}

/* ───────────── Main ───────────── */

async function main() {
  const manifest: MediaManifest = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/media-manifest.json"), "utf8"));
  const shipped: FeaturesData = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/features.json"), "utf8"));
  const archive = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/hash-index.json"), "utf8"));
  const factChecks = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/factchecks.json"), "utf8")).records;
  const linker = new EntityLinker(GAZETTEER);
  const cache = loadCache();
  let extractor: Awaited<ReturnType<typeof pipeline>> | null = null;

  const seeds = [SEED, ...Array.from({ length: N_SEEDS - 1 }, (_, i) => 7_000_003 + i * 7919)];
  const rows: Row[] = [];
  for (const [si, seedNo] of seeds.entries()) {
    const { feed, truth } = generateSeed(seedNo, manifest);
    // Meaning vectors for texts not seen before.
    const missing = [...new Set(feed.posts.map((p) => p.text))].filter((t) => !cache.has(t));
    if (missing.length) {
      extractor ??= await pipeline("feature-extraction", shipped.model, { dtype: "q8" });
      for (let i = 0; i < missing.length; i += 32) {
        const batch = missing.slice(i, i + 32);
        const out = await (extractor as (x: string[], o: object) => Promise<{ data: Float32Array }>)(batch.map((t) => "query: " + t), { pooling: "mean", normalize: true });
        batch.forEach((t, j) => cache.set(t, out.data.slice(j * DIM, (j + 1) * DIM)));
      }
      saveCache(cache);
    }
    const order = feed.posts.map((p) => p.id);
    const flat = new Float32Array(order.length * DIM);
    feed.posts.forEach((p, i) => flat.set(cache.get(p.text)!, i * DIM));
    const { data: q, scale } = quantizeInt8(flat);
    const features: FeaturesData = {
      model: shipped.model,
      dim: DIM,
      scale,
      order,
      images: shipped.images,
      posts: Object.fromEntries(feed.posts.map((p) => [p.id, { simhash: toHex64(simhash64(p.text)), entities: linker.link(p.text), media: p.media.map((m) => m.sha256) }])),
    };
    const e = new EchelonEngine(feed, features, q);
    e.runAll();
    const simStart = Date.parse(feed.simStart);
    let n = 0;
    for (const s of e.narratives().filter((x) => x.entities.length && x.size >= 8)) {
      const st = e.clusterer.narratives.get(s.id)!;
      // The story most of its members belong to; chatter-led clusters are skipped.
      const votes = new Map<string, number>();
      for (const m of st.members) {
        const sid = truth.storyOf[m.post.id];
        if (sid) votes.set(sid, (votes.get(sid) ?? 0) + 1);
      }
      const top = [...votes].sort((a, b) => b[1] - a[1])[0];
      if (!top || top[1] < st.members.length / 2) continue;
      const story = truth.stories.find((x) => x.id === top[0])!;
      const all = st.members.slice().sort((a, b) => a.t - b.t);
      const pts: Row[] = [];
      for (let t = all[0].t; ; t = Math.min(t + STEP_MS, all[all.length - 1].t)) {
        const prefix = all.filter((p) => p.t <= t);
        if (prefix.length >= 3) {
          const lin = buildLineage(prefix) ?? { rootId: prefix[0].post.id, edges: [] };
          const r = await verifyStory({ storyId: s.id, posts: prefix, journey: buildJourney(lin, prefix.map((p) => p.post)), accounts: e.accounts, simStart, archive, factChecks });
          const f = judgeFeatures(r.evidence);
          pts.push({ seed: seedNo, story: story.id, label: story.label, y: story.label === "likely_authentic" ? 0 : 1, x: KEYS.map((k) => f[k]), w: 0, final: false });
        }
        if (t >= all[all.length - 1].t) break;
      }
      if (!pts.length) continue;
      pts.forEach((p) => (p.w = 1 / pts.length));
      pts[pts.length - 1].final = true;
      rows.push(...pts);
      n++;
    }
    console.log(`morning ${si + 1}/${seeds.length} (seed ${seedNo}): ${n} stories, ${rows.length} checks so far`);
  }

  const idx = TRAINED.map((k) => KEYS.indexOf(k));
  const band = PLACEHOLDER.abstainBand;
  const W0 = PLACEHOLDER.weights as Record<string, number>;
  const placeholderP = (x: number[]) => sigmoid(PLACEHOLDER.bias + KEYS.reduce((z, k, j) => z + (W0[k] ?? 0) * x[j], 0));

  const phP = rows.map((r) => placeholderP(r.x));
  /** Held-out probabilities when rows are split into groups and each group is predicted by a model trained on the rest. */
  const heldOut = (group: (r: Row) => string | number) => {
    const p: number[] = new Array(rows.length);
    for (const g of new Set(rows.map(group))) {
      const m = fit(rows.filter((r) => group(r) !== g), idx);
      rows.forEach((r, i) => {
        if (group(r) === g) p[i] = predict(m, idx, r.x);
      });
    }
    return p;
  };
  const stories = [...new Set(rows.map((r) => r.story))].sort();
  const byStory = heldOut((r) => r.story);
  const byMorning = heldOut((r) => r.seed);
  const full = fit(rows, idx);
  const inSampleP = rows.map((r) => predict(full, idx, r.x));
  const heldP = byStory;
  const trained = score(rows, byStory);
  const mornings = score(rows, byMorning);
  const inSample = score(rows, inSampleP);
  const placeholder = score(rows, phP);

  // Final verdicts per story instance (last check).
  const finals = rows.map((r, i) => ({ r, p: heldP[i], pm: byMorning[i], p0: phP[i] })).filter((x) => x.r.final);
  const tally = (key: "p" | "pm" | "p0") => {
    let correct = 0;
    let wrong = 0;
    let abstained = 0;
    for (const f of finals) {
      const d = decide(f[key], band);
      if (d === "abstain") abstained++;
      else if ((d === "misleading") === (f.r.y === 1)) correct++;
      else wrong++;
    }
    return { correct, wrong, abstained, total: finals.length };
  };
  const perStory = stories.map((sid) => {
    const fs_ = finals.filter((f) => f.r.story === sid);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const r3 = (x: number) => Math.round(x * 1000) / 1000;
    return { story: sid, label: fs_[0].r.label, mornings: fs_.length, heldOutMornings: r3(mean(fs_.map((f) => f.pm))), heldOutStory: r3(mean(fs_.map((f) => f.p))), placeholder: r3(mean(fs_.map((f) => f.p0))) };
  });

  // The model the judge ships: trained on every story.
  const final = full;
  const weights: Record<string, number> = {};
  KEYS.forEach((k) => {
    const j = idx.indexOf(KEYS.indexOf(k));
    weights[k] = j >= 0 ? Math.round(final.w[j] * 1000) / 1000 : (W0[k] ?? 0);
  });
  const round = (x: number) => Math.round(x * 10000) / 10000;
  const out = {
    placeholder: false,
    version: `judge-trained-${new Date().toISOString().slice(0, 10)}`,
    note: "Trained by scripts/train-judge.ts on simulated mornings. Untrained features keep hand-set weights.",
    trainedOn: { mornings: seeds.length, storyInstances: finals.length, checks: rows.length, stories: stories.length },
    untrained: UNTRAINED,
    bias: round(final.b),
    weights,
    abstainBand: band,
    mechanismFloor: PLACEHOLDER.mechanismFloor,
  };
  fs.writeFileSync(path.join(ROOT, "engine/judge/weights.json"), JSON.stringify(out, null, 2) + "\n");
  const pack = (x: ReturnType<typeof score>, verdicts: ReturnType<typeof tally> | null) => ({
    brier: round(x.brier),
    logloss: round(x.logloss),
    ece: round(x.ece),
    reliability: x.bins.map((b) => ({ ...b, predicted: round(b.predicted), observed: round(b.observed), share: round(b.share) })),
    ...(verdicts ? { finalVerdicts: verdicts } : {}),
  });
  const report = {
    trainedOn: out.trainedOn,
    abstainBand: band,
    heldOutMornings: { method: "Each simulated morning is held out in turn; the model is trained on the other mornings and scored on the held-out one. New instances of known kinds of story.", ...pack(mornings, tally("pm")) },
    heldOutStories: { method: "Each story is held out in turn across every morning; the model never saw that kind of story. The harder test: some evidence types appear in only two stories.", ...pack(trained, tally("p")) },
    inSample: { method: "Trained and scored on all rows (the shipped model). Optimistic by construction.", ...pack(inSample, null) },
    placeholder: { method: "The previous hand-set weights, scored on all rows. They were tuned by hand on these same stories, so this is not a held-out score.", ...pack(placeholder, tally("p0")) },
    perStory,
    weights: out.weights,
    bias: out.bias,
  };
  fs.writeFileSync(path.join(ROOT, "data/judge-calibration.json"), JSON.stringify(report, null, 1));

  const f3 = (x: number) => x.toFixed(3);
  const line = (name: string, x: ReturnType<typeof score>, v?: object) => console.log(`${name.padEnd(16)} brier ${f3(x.brier)}  logloss ${f3(x.logloss)}  ECE ${f3(x.ece)}`, v ?? "");
  console.log(`\n${rows.length} checks of ${finals.length} story instances over ${seeds.length} mornings`);
  line("held-out morning", mornings, tally("pm"));
  line("held-out story", trained, tally("p"));
  line("in-sample", inSample);
  line("hand-set", placeholder, tally("p0"));
  console.log("reliability (held-out mornings):");
  for (const b of mornings.bins) console.log(`  ${b.lo.toFixed(1)}-${b.hi.toFixed(1)}  said ${f3(b.predicted)}  was ${f3(b.observed)}  (${(b.share * 100).toFixed(1)}% of checks)`);
  for (const s of perStory) console.log(`  ${s.story.padEnd(5)} ${s.label.padEnd(21)} morning-out ${f3(s.heldOutMornings)}  story-out ${f3(s.heldOutStory)}  hand-set ${f3(s.placeholder)}`);
  console.log("weights", out.weights, "bias", out.bias);
}
main();
