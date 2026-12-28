/**
 * Exports what Echelon found on the 72-hour blackout campaign (S-C2 in the simulator)
 * for the landing page, so every number and every puzzle in the Vault is real engine output.
 *
 *   npm run data:vault
 */
import fs from "node:fs";
import path from "node:path";
import type { Evidence } from "@/engine/contracts";
import { buildJourney } from "@/engine/lineage/journey";
import { verifyStory } from "@/engine/router/router";
import { EchelonEngine } from "@/engine/runtime/engine";
import { ROOT, loadSeedData } from "./lib/load";

const STORY = "S-C2";
const MIN = 60_000;
const DAY = 86_400_000;
const BINS = 30;

async function main() {
  const { seed, features, embeddings, truth } = loadSeedData();
  const read = (p: string) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
  const archive = read("public/data/hash-index.json");
  const factChecks = read("public/data/factchecks.json").records;
  const timeline = read("data/timeline-eval.json").rows.find((r: { story: string }) => r.story === STORY);

  const engine = new EchelonEngine(seed, features, embeddings);
  engine.runAll();
  const simStart = Date.parse(seed.simStart);

  // The narrative holding most of the planted blackout story's posts.
  const share = (n: { id: string }) => engine.narrative(n.id)!.memberIds.filter((id) => truth.storyOf[id] === STORY).length;
  const pick = engine.narratives().reduce((a, b) => (share(b) > share(a) ? b : a));
  if (!share(pick)) throw new Error("Blackout story not found");
  const posts = engine.clusterer.narratives.get(pick.id)!.members;
  const journey = buildJourney(
    engine.lineage(pick.id)!,
    posts.map((m) => m.post),
  );
  const { evidence, verdict } = await verifyStory({ storyId: pick.id, posts, journey, accounts: engine.accounts, simStart, archive, factChecks });

  const sorted = posts.slice().sort((a, b) => a.t - b.t);
  const t0 = sorted[0].t;
  const perBin = (sorted[sorted.length - 1].t - t0) / MIN / BINS;
  const bins = new Array<number>(BINS).fill(0);
  for (const p of sorted) bins[Math.min(BINS - 1, Math.floor((p.t - t0) / MIN / Math.max(3, perBin)))]++;

  // One age per account, in the order the accounts joined in.
  const ages = new Map<string, number>();
  for (const p of sorted) {
    const a = engine.accounts.get(p.post.authorId);
    if (a && !ages.has(a.id)) ages.set(a.id, Math.round((simStart - Date.parse(a.createdAt)) / DAY));
  }

  const at = new Map(journey.steps.map((s, i) => [s.id, i]));
  const card = posts.flatMap((p) => p.f.images)[0];
  const first = sorted[0].post;
  const author = engine.accounts.get(first.authorId)!;
  const out = {
    storyId: pick.id,
    posts: posts.length,
    firstPost: {
      handle: `@${author.handle.replace(/^@/, "")}`,
      accountDays: Math.round((simStart - Date.parse(author.createdAt)) / DAY),
      shares: first.forwardCount,
    },
    /** Parent of each version in the family tree; -1 is the first post. */
    parents: journey.steps.map((s) => (s.parent ? at.get(s.parent)! : -1)),
    accountAges: [...ages.values()],
    /** Posts per three minutes since the first one. */
    postsPerBin: bins,
    /** The shared picture's fingerprint, and those of the archive photos it was compared with. */
    pictureHash: BigInt(card.phash).toString(16).padStart(16, "0"),
    archiveHashes: (archive as { phash: string }[]).map((a) => a.phash),
    pictureEdited: evidence.some((e: Evidence) => e.signal === "image_edit_lineage"),
    pictureInArchive: evidence.some((e: Evidence) => e.signal === "archive_match" && e.value !== null),
    /** One entry per check: did it run? */
    checksRan: evidence.map((e: Evidence) => e.status === "ok"),
    verdict: { label: verdict.label, probability: verdict.probability },
    flaggedMin: timeline.flaggedMin as number,
  };
  fs.writeFileSync(path.join(ROOT, "data/vault-story.json"), JSON.stringify(out, null, 1) + "\n");
  console.log(
    `vault: ${out.storyId}, ${out.posts} posts, ${out.parents.length} versions, ${out.accountAges.length} accounts, ${out.checksRan.filter((r) => !r).length} checks not run`,
  );
}
main();
