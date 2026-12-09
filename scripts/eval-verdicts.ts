/**
 * Runs every story through the agents and the judge and compares the verdict
 * with the simulator's ground truth. Writes data/verdict-eval.json.
 * Media checks that need a browser canvas (error level analysis) are left out.
 */
import fs from "node:fs";
import path from "node:path";
import { buildJourney } from "@/engine/lineage/journey";
import { verifyStory } from "@/engine/router/router";
import { JUDGE } from "@/engine/judge/judge";
import { EchelonEngine } from "@/engine/runtime/engine";
import { loadSeedData, ROOT } from "./lib/load";

async function main() {
  const { seed, features, embeddings, truth } = loadSeedData();
  const archive = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/hash-index.json"), "utf8"));
  const factChecks = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/factchecks.json"), "utf8")).records;
  const e = new EchelonEngine(seed, features, embeddings);
  e.runAll();
  const simStart = Date.parse(seed.simStart);
  const rows = [];
  for (const s of e.narratives().filter((n) => n.entities.length && n.size >= 8)) {
    const st = e.clusterer.narratives.get(s.id)!;
    const story: string = truth.storyOf[st.members[0].post.id] ?? "?";
    const want: string = truth.stories.find((x: { id: string }) => x.id === story)?.label ?? "unknown";
    const journey = buildJourney(e.lineage(s.id)!, st.members.map((m) => m.post));
    const r = await verifyStory({ storyId: s.id, posts: st.members, journey, accounts: e.accounts, simStart, archive, factChecks });
    rows.push({ story, narrative: s.id, truth: want, verdict: r.verdict.label, probability: r.verdict.probability, abstained: r.verdict.abstained, explanationEn: r.verdict.explanationEn, explanationHi: r.verdict.explanationHi, reasons: r.verdict.topEvidenceIds.map((id) => r.evidence.find((e) => e.id === id)?.reason).filter(Boolean).slice(0, 3) });
  }
  const decided = rows.filter((r) => !r.abstained);
  const correct = rows.filter((r) => r.verdict === r.truth).length;
  const wrong = decided.filter((r) => r.verdict !== r.truth).length;
  for (const r of rows) console.log(`${r.story.padEnd(5)} ${r.truth.padEnd(21)} ${r.verdict.padEnd(21)} ${r.probability.toFixed(2)}${r.verdict === r.truth ? "" : r.abstained ? "  (abstained)" : "  WRONG"}`);
  console.log(`\ncorrect ${correct}/${rows.length}, abstained ${rows.length - decided.length}, wrong when deciding ${wrong}/${decided.length}`);
  fs.writeFileSync(path.join(ROOT, "data/verdict-eval.json"), JSON.stringify({ placeholderWeights: JUDGE.placeholder, correct, total: rows.length, abstained: rows.length - decided.length, wrongWhenDeciding: wrong, rows }, null, 1));
}
main();
