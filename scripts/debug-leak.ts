/** Diagnostics: which posts of a story leak into which narrative, and why. */
import { DEFAULT_CLUSTER_CONFIG } from "../engine/narratives/cluster";
import { EchelonEngine } from "../engine/runtime/engine";
import { loadSeedData } from "./lib/load";
const [story, cfgJson] = [process.argv[2], process.argv[3]];
const { seed, features, embeddings, truth } = loadSeedData();
const engine = new EchelonEngine(seed, features, embeddings, { ...DEFAULT_CLUSTER_CONFIG, ...JSON.parse(cfgJson ?? "{}") });
const events = engine.runAll();
const main = new Map<string, number>();
const asg = engine.assignments();
for (const [pid, n] of asg) if (truth.storyOf[pid] === story) main.set(n, (main.get(n) ?? 0) + 1);
const home = [...main].sort((a, b) => b[1] - a[1])[0][0];
const byId = new Map(seed.posts.map((p) => [p.id, p]));
let shown = 0;
for (const e of events) {
  if (e.type === "merged") { const into = e.m.into, from = e.m.from; console.log(`MERGE ${from} -> ${into} sim ${e.m.similarity.toFixed(2)} @${new Date(e.t).toISOString().slice(11,16)}`); continue; }
  if (e.type !== "assigned" || truth.storyOf[e.postId] !== story || asg.get(e.postId) === home || shown++ > 12) continue;
  const p = byId.get(e.postId)!;
  console.log(e.postId, p.platform, p.lang, e.a.kind, e.a.narrativeId, "->", asg.get(e.postId), JSON.stringify(e.a.parts), e.a.score.toFixed(2), "|", p.text.slice(0, 70));
}
