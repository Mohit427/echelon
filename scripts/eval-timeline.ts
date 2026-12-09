/** When each story was spotted and first flagged, against ground truth. Writes data/timeline-eval.json. */
import fs from "node:fs";
import path from "node:path";
import { replayVerdicts } from "@/engine/router/timeline";
import { JUDGE } from "@/engine/judge/judge";
import { EchelonEngine } from "@/engine/runtime/engine";
import { loadSeedData, ROOT } from "./lib/load";

async function main() {
  const { seed, features, embeddings, truth } = loadSeedData();
  const archive = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/hash-index.json"), "utf8"));
  const factChecks = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/factchecks.json"), "utf8")).records;
  const e = new EchelonEngine(seed, features, embeddings);
  const promoted = new Map<string, number>();
  for (const ev of e.runAll()) if (ev.type === "promoted") promoted.set(ev.narrativeId, ev.t);
  const simStart = Date.parse(seed.simStart);
  const rows = [];
  const min = (ms: number) => Math.round(ms / 60_000);
  for (const s of e.narratives().filter((n) => n.entities.length && n.size >= 8)) {
    const st = e.clusterer.narratives.get(s.id)!;
    const story: string = truth.storyOf[st.members[0].post.id] ?? "?";
    const want: string = truth.stories.find((x: { id: string }) => x.id === story)?.label ?? "?";
    const first = Math.min(...st.members.map((m) => m.t));
    let spotted: number | null = null;
    for (const [nid, t] of promoted) if (e.clusterer.resolve(nid) === s.id && (spotted === null || t < spotted)) spotted = t;
    const { flagged } = await replayVerdicts(st.members, { storyId: s.id, accounts: e.accounts, simStart, archive, factChecks });
    rows.push({ story, truth: want, spottedMin: spotted === null ? null : min(spotted - first), flaggedMin: flagged ? min(flagged.t - first) : null, flaggedAs: flagged?.label ?? null });
  }
  for (const r of rows) console.log(`${r.story.padEnd(5)} ${r.truth.padEnd(21)} spotted T+${r.spottedMin}  flagged ${r.flaggedMin === null ? "never" : `T+${r.flaggedMin} as ${r.flaggedAs}`}`);
  fs.writeFileSync(path.join(ROOT, "data/timeline-eval.json"), JSON.stringify({ placeholderWeights: JUDGE.placeholder, rows }, null, 1));
}
main();
