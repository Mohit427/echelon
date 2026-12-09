/**
 * Exports one real story journey (the Old Port "40 missing" rumour) for the landing
 * page's demo, so the preview shows actual engine output without starting the worker.
 */
import fs from "node:fs";
import path from "node:path";
import { buildJourney } from "@/engine/lineage/journey";
import { EchelonEngine } from "@/engine/runtime/engine";
import { clusterMetrics } from "@/engine/eval/clusterMetrics";
import { ROOT, loadSeedData } from "./lib/load";

const { seed, features, embeddings, truth } = loadSeedData();
const engine = new EchelonEngine(seed, features, embeddings);
engine.runAll();

// The narrative holding most of the planted Old Port story's posts.
const share = (n: { id: string }) => engine.narrative(n.id)!.memberIds.filter((id) => truth.storyOf[id] === "S-M3").length;
const pick = engine.narratives().reduce((a, b) => (share(b) > share(a) ? b : a));
if (!pick) throw new Error("Old Port story not found");
const nar = engine.narrative(pick.id)!;
const want = new Set(nar.memberIds);
const posts = engine.posts.filter((p) => want.has(p.id));
const journey = buildJourney(nar.lineage!, posts);
const keep = new Set(journey.steps.map((s) => s.firstPostId));
const shownPosts = posts.filter((p) => keep.has(p.id));

// Headline numbers for the landing page, computed here rather than typed by hand.
const assignments = engine.assignments();
const active = new Set(engine.narratives().map((n) => n.id));
const m = clusterMetrics(assignments, truth.storyOf, active);

const out = {
  storyId: pick.id,
  journey: { ...journey, steps: journey.steps.map((s) => ({ ...s, postIds: s.postIds.slice(0, 1).concat(Array(s.postIds.length - 1).fill("")) })) },
  posts: shownPosts,
  metrics: {
    precision: Math.round(m.precision * 1000) / 1000,
    recall: Math.round(m.recall * 1000) / 1000,
    posts: seed.posts.length,
    stories: truth.stories.length,
  },
};
fs.writeFileSync(path.join(ROOT, "data/showcase.json"), JSON.stringify(out));
console.log(`showcase: ${pick.id}, ${journey.steps.length} steps, ${(JSON.stringify(out).length / 1024).toFixed(1)} KB`, out.metrics);
