/**
 * Grid-searches clustering weights and thresholds against simulator ground truth,
 * then reports the chosen config and per-story recovery.
 *   npx tsx scripts/tune-clustering.ts [--quick]
 */
import { DEFAULT_CLUSTER_CONFIG, type ClusterConfig } from "../engine/narratives/cluster";
import { clusterMetrics } from "../engine/eval/clusterMetrics";
import { EchelonEngine } from "../engine/runtime/engine";
import { loadSeedData } from "./lib/load";

const { seed, features, embeddings, truth } = loadSeedData();

function evaluate(cfg: ClusterConfig) {
  const engine = new EchelonEngine(seed, features, embeddings, cfg);
  engine.runAll();
  const active = new Set(engine.narratives().map((n) => n.id));
  return { m: clusterMetrics(engine.assignments(), truth.storyOf, active), engine };
}

const quick = process.argv.includes("--quick");
const grid: Partial<ClusterConfig>[] = quick ? [{}] : [];
if (!quick) for (const cosFloor of quick ? [0.85] : [0.83, 0.85, 0.87])
  for (const cosCeil of quick ? [0.94] : [0.92, 0.95])
    for (const joinThreshold of quick ? [0.55] : [0.35, 0.4, 0.45, 0.5])
    for (const mergeThreshold of quick ? [0.9] : [0.75, 0.85])
      for (const [wEmbedding, wFingerprint, wEntity] of quick
        ? [[0.6, 0.25, 0.15]]
        : [
            [0.6, 0.25, 0.15],
            [0.5, 0.3, 0.2],
            [0.7, 0.15, 0.15],
            [0.55, 0.2, 0.25],
          ])
        grid.push({ cosFloor, cosCeil, joinThreshold, mergeThreshold, wEmbedding, wFingerprint, wEntity });

let best: { cfg: ClusterConfig; f1: number; p: number; r: number } | null = null;
const t0 = Date.now();
for (const g of grid) {
  const cfg = { ...DEFAULT_CLUSTER_CONFIG, ...g };
  const { m } = evaluate(cfg);
  if (!best || m.f1 > best.f1) best = { cfg, f1: m.f1, p: m.precision, r: m.recall };
}
console.log(`searched ${grid.length} configs in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const { m, engine } = evaluate(best!.cfg);
const asg = engine.assignments();
/** Where a story's posts went, besides its main narrative (narrative:count, "cand" = still a candidate). */
function leaks(story: string) {
  const counts = new Map<string, number>();
  const active = new Set(engine.narratives().map((n) => n.id));
  for (const [pid, n] of asg) if (truth.storyOf[pid] === story) {
    const k = active.has(n) ? n : "cand";
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(1, 5).map(([k, c]) => `${k}:${c}`).join(" ");
}
console.log("best", JSON.stringify(best!.cfg));
console.log(`precision ${m.precision.toFixed(3)}  recall ${m.recall.toFixed(3)}  F1 ${m.f1.toFixed(3)}`);
console.log(`active narratives ${engine.narratives().length}`);
for (const [s, v] of Object.entries(m.perStory).sort())
  console.log(`  ${s.padEnd(5)} ${(v.recovered * 100).toFixed(0).padStart(3)}% of ${v.size} in ${v.narrative}  ${leaks(s)}`);
