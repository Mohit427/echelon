/**
 * Clustering sweep on a feed with an answer key: `npx tsx scripts/tune-cluster.ts --feed dev`.
 * Tune on dev; confirm the chosen settings on validation; never look at heldout.
 * Reports, per setting: pairwise F1 over planted stories, how many planted stories share an
 * engine story with another (merged), and mean share of each story's posts gathered together.
 */
import fs from "node:fs";
import path from "node:path";
import { clusterMetrics } from "../engine/eval/clusterMetrics";
import { ingestItems } from "../engine/feed/ingest";
import { FeedItem } from "../engine/feed/schema";
import { DEFAULT_CLUSTER_CONFIG, type ClusterConfig } from "../engine/narratives/cluster";
import type { AnswerKey } from "../simulator/v2/generate";
import { emptyEngine, nodeTools, ROOT } from "./lib/pipeline";

const args = process.argv.slice(2);
const feed = args[args.indexOf("--feed") + 1] ?? "dev";

async function main() {
  const dir = path.join(ROOT, "data/feeds", feed);
  const items = fs.readFileSync(path.join(dir, "feed.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => FeedItem.parse(JSON.parse(l)));
  const key: AnswerKey = JSON.parse(fs.readFileSync(path.join(ROOT, "simulator/answer-keys", `${feed}.json`), "utf8"));
  const storyOf = Object.fromEntries(Object.entries(key.items).map(([id, a]) => [id, a.story]));
  const raw = await nodeTools({ mediaBase: dir });
  // Fingerprints do not depend on the clustering settings: read each file once.
  const memo = new Map<string, ReturnType<NonNullable<typeof raw.image>>>();
  const once = (f: NonNullable<typeof raw.image>) => (src: string, id: string) => {
    if (!memo.has(src)) memo.set(src, f(src, id));
    return memo.get(src)!.then((x) => x && { ...x, mediaId: id });
  };
  const tools = { ...raw, image: once(raw.image!), video: once(raw.video!) };
  const grid: Partial<ClusterConfig>[] = [];
  for (const wEntity of [0.2, 0.1, 0.05])
    for (const cosFloor of [0.83, 0.85, 0.87])
      for (const joinThreshold of [0.35, 0.4]) grid.push({ wEntity, wEmbedding: 0.7 - wEntity, cosFloor, joinThreshold });
  console.log("wEnt  wEmb  floor  join |   F1   merged  gathered  stories");
  for (const g of grid) {
    const cfg = { ...DEFAULT_CLUSTER_CONFIG, ...g };
    const engine = emptyEngine(cfg);
    await ingestItems(engine, items, tools);
    engine.clusterer.mergePass();
    const predicted = new Map(items.map((i) => [i.id, engine.clusterer.narrativeOf(i.id)!]));
    const active = new Set([...engine.clusterer.narratives.values()].filter((n) => n.status === "active").map((n) => n.id));
    const m = clusterMetrics(predicted, storyOf, active);
    const homes = Object.values(m.perStory).map((s) => s.narrative);
    const merged = homes.filter((h, i) => h && homes.indexOf(h) !== i || (h && homes.lastIndexOf(h) !== i)).length;
    const gathered = Object.values(m.perStory).reduce((a, s) => a + s.recovered, 0) / homes.length;
    console.log(`${cfg.wEntity.toFixed(2)}  ${cfg.wEmbedding.toFixed(2)}  ${cfg.cosFloor.toFixed(2)}  ${cfg.joinThreshold.toFixed(2)} | ${m.f1.toFixed(3)}  ${String(merged).padStart(4)}    ${gathered.toFixed(3)}    ${active.size}`);
  }
  raw.flush();
}
main();
