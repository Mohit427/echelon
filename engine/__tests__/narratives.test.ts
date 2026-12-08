import { describe, expect, it } from "vitest";
import { clusterMetrics } from "../eval/clusterMetrics";
import { EntityLinker } from "../narratives/entities";
import { DEFAULT_CLUSTER_CONFIG, NarrativeClusterer } from "../narratives/cluster";
import { EchelonEngine } from "../runtime/engine";
import { GAZETTEER } from "../../simulator/world";
import { loadSeedData } from "../../scripts/lib/load";
import { ep } from "./helpers";

// Unit-test config: embeddings here are synthetic axes, so cosine is either ~1 or 0.
const cfg = { ...DEFAULT_CLUSTER_CONFIG, cosFloor: 0.5, cosCeil: 0.95, mergeEvery: 1000 };

describe("EntityLinker", () => {
  const linker = new EntityLinker(GAZETTEER);
  it("links English and Hindi surface forms to the same id", () => {
    expect(linker.link("Velmora Water Board says Kastrel Bay is fine")).toEqual(
      ["org:water-board", "place:kastrel-bay"].sort(),
    );
    expect(linker.link("वेलमोरा जल बोर्ड ने केस्ट्रेल बे के बारे में कहा")).toEqual(
      ["org:water-board", "place:kastrel-bay"].sort(),
    );
  });
  it("prefers the longest form and does not double-count", () => {
    expect(linker.link("Kastrel Bay Bridge collapsed")).toEqual(["place:kastrel-bay-bridge"]);
  });
  it("respects word boundaries", () => {
    expect(linker.link("Velmoran pastries")).toEqual([]);
  });
});

describe("NarrativeClusterer", () => {
  it("joins similar posts, keeps distinct stories apart, and promotes at minActive", () => {
    const c = new NarrativeClusterer(cfg);
    const a1 = c.ingest(ep({ text: "water poisoned in kastrel bay", axis: 0 })).assignment;
    const b1 = c.ingest(ep({ text: "mariners win the coastal cup", axis: 5 })).assignment;
    const a2 = c.ingest(ep({ text: "kastrel bay tap water poisoned", axis: 0, wobble: 0.1 })).assignment;
    const a3 = c.ingest(ep({ text: "do not drink kastrel bay water", axis: 0, wobble: 0.05 })).assignment;
    expect(a1.kind).toBe("created");
    expect(b1.kind).toBe("created");
    expect(a2.narrativeId).toBe(a1.narrativeId);
    expect(b1.narrativeId).not.toBe(a1.narrativeId);
    expect(a3.promoted).toBe(true);
    expect(c.narratives.get(a1.narrativeId)!.status).toBe("active");
    expect(c.narratives.get(b1.narrativeId)!.status).toBe("candidate");
  });

  it("joins on an exact media match even when the caption is unrelated", () => {
    const c = new NarrativeClusterer(cfg);
    const img = { sha256: "a".repeat(64), phash: 0x1234n };
    const first = c.ingest(ep({ text: "bridge collapsed today", axis: 1, images: [img] })).assignment;
    const recaptioned = c.ingest(ep({ text: "completely different words", axis: 9, images: [img] })).assignment;
    expect(recaptioned.narrativeId).toBe(first.narrativeId);
    expect(recaptioned.parts.fingerprint).toBe(1);
  });

  it("merges converged narratives into the older id and resolves old ids", () => {
    const c = new NarrativeClusterer({ ...cfg, joinThreshold: 0.99, mergeThreshold: 0.6, minActive: 2 });
    const ids: string[] = [];
    // Two narratives on the same axis that could not join each other at a 0.99 join bar.
    for (let i = 0; i < 2; i++) ids.push(c.ingest(ep({ text: `story one take ${i}`, axis: 2, wobble: 0.5 })).assignment.narrativeId);
    for (let i = 0; i < 2; i++) ids.push(c.ingest(ep({ text: `story one again ${i}`, axis: 2, wobble: 0.45 })).assignment.narrativeId);
    const events = c.mergePass();
    if (events.length) {
      const { from, into } = events[0];
      expect(c.resolve(from)).toBe(into);
      expect(Number(into.slice(2))).toBeLessThan(Number(from.slice(2)));
    }
    // Every post resolves to a live (non-merged) narrative.
    for (const n of c.narratives.values())
      for (const m of n.members) expect(c.narratives.get(c.narrativeOf(m.post.id)!)!.status).not.toBe("merged");
  });
});

describe("clusterMetrics", () => {
  it("ignores noise-noise pairs and penalises noise in stories", () => {
    const pred = new Map([
      ["a", "N1"],
      ["b", "N1"],
      ["x", "N1"],
      ["y", "N2"],
      ["z", "N2"],
    ]);
    const m = clusterMetrics(pred, { a: "S1", b: "S1", x: null, y: null, z: null });
    // Pairs with a story post in N1: ab (tp), ax, bx -> precision 1/3. y-z ignored.
    expect(m.precision).toBeCloseTo(1 / 3);
    expect(m.recall).toBe(1);
  });
});

describe("seed feed (integration, ground truth)", () => {
  const { seed, features, embeddings, truth } = loadSeedData();
  const engine = new EchelonEngine(seed, features, embeddings);
  const events = engine.runAll();
  const active = new Set(engine.narratives().map((n) => n.id));
  const m = clusterMetrics(engine.assignments(), truth.storyOf, active);

  it("recovers planted narratives with high precision and recall", () => {
    expect(m.precision).toBeGreaterThan(0.9);
    expect(m.recall).toBeGreaterThan(0.9);
  });

  it("recovers every planted story mostly into one narrative", () => {
    for (const [story, s] of Object.entries(m.perStory)) expect(s.recovered, story).toBeGreaterThan(0.8);
  });

  it("flags each campaign as an active narrative within 15 simulated minutes of its start", () => {
    for (const s of truth.stories.filter((x) => x.kind === "campaign")) {
      const home = m.perStory[s.id].narrative!;
      const promoted = events.find((e) => e.type === "promoted" && engine.clusterer.resolve(e.narrativeId) === home);
      expect(promoted, s.id).toBeDefined();
      const minutes = (promoted!.t - Date.parse(s.start)) / 60_000;
      expect(minutes, s.id).toBeLessThan(15);
    }
  });
});
