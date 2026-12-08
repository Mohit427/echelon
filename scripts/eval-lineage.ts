/** Reports lineage quality on the planted mutation stories. */
import { lineageMetrics } from "../engine/eval/lineageMetrics";
import { EchelonEngine } from "../engine/runtime/engine";
import { loadSeedData } from "./lib/load";
const { seed, features, embeddings, truth } = loadSeedData();
const engine = new EchelonEngine(seed, features, embeddings);
engine.runAll();
const asg = engine.assignments();
for (const story of ["S-M1", "S-M2", "S-M3"]) {
  const posts = truth.stories.find((s) => s.id === story)!.postIds;
  const counts = new Map<string, number>();
  for (const p of posts) counts.set(asg.get(p)!, (counts.get(asg.get(p)!) ?? 0) + 1);
  const nid = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const m = lineageMetrics(engine.lineage(nid)!, story, truth);
  console.log(`${story} in ${nid}: root ${m.rootCorrect ? "ok" : "WRONG"}, parent-stage ${(m.parentStageAccuracy * 100).toFixed(0)}%, mutation labels ${(m.mutationLabelRecall * 100).toFixed(0)}%`);
  for (const x of m.mutations.filter((x) => !x.truth.includes("reencode"))) console.log(`   ${x.childId} truth [${x.truth}] got [${x.got}]`);
  const re = m.mutations.filter((x) => x.truth.includes("reencode"));
  if (re.length) console.log(`   reencode: ${re.filter((x) => x.got.includes("reencode")).length}/${re.length} labelled`);
}
