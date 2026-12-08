import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadSeedData, ROOT } from "../../scripts/lib/load";
import { Evidence } from "../contracts";
import { notChecked, type AgentRun, type StoryContext } from "../agents/types";
import { explain } from "../judge/explain";
import { features, judge } from "../judge/judge";
import { buildJourney } from "../lineage/journey";
import { BM25 } from "../retrieval/bm25";
import { verifyStory } from "../router/router";
import { EchelonEngine } from "../runtime/engine";

const ok = (signal: string, direction: Evidence["direction"], strength: number): Evidence =>
  Evidence.parse({ id: signal, agent: "claim_check", signal, value: 1, direction, strength, status: "ok", reason: `${signal}.`, postIds: [] });

describe("BM25", () => {
  it("ranks the document sharing rare words first, in both scripts", () => {
    const bm = new BM25(["the bridge collapsed at kastrel bay", "metro fares will triple", "पुल टूट गया केस्ट्रेल बे"]);
    const en = bm.search("Kastrel Bay bridge collapse");
    expect(en[0].score).toBeGreaterThan(en[1].score);
    expect(en[0].matched).toContain("kastrel");
    const hi = bm.search("केस्ट्रेल बे का पुल");
    expect(hi[2].score).toBeGreaterThan(hi[1].score);
  });
});

describe("judge", () => {
  it("gives not-checked evidence no weight at all", () => {
    const base = [ok("fact_check_match", "supports_false", 0.9)];
    const withUnchecked = [...base, notChecked("media_forensics", "ai_image_detector", "not trained")];
    expect(features(withUnchecked)).toEqual(features(base));
    expect(judge(withUnchecked).probability).toBe(judge(base).probability);
  });

  it("rejects evidence that is not checked yet claims a direction", () => {
    expect(() => Evidence.parse({ ...notChecked("provenance", "x", "y"), direction: "supports_false", strength: 0.5 })).toThrow();
  });

  it("abstains with no evidence instead of guessing", () => {
    const v = judge([]);
    expect(v.label).toBe("unverified");
    expect(v.abstained).toBe(true);
  });

  it("names the mechanism with the strongest evidence", () => {
    expect(judge([ok("archive_match", "supports_false", 0.9)]).label).toBe("missing_context");
    expect(judge([ok("coordination_score", "supports_false", 0.86)]).label).toBe("coordinated_campaign");
    expect(judge([ok("fact_check_match", "supports_true", 0.9)]).label).toBe("likely_authentic");
  });

  it("writes both languages and only from the records it was given", () => {
    const top = [ok("archive_match", "supports_false", 0.9)];
    const { en, hi } = explain("missing_context", 0.97, false, top, top);
    expect(en).toContain("archive_match.");
    expect(hi).toMatch(/[ऀ-ॿ]/);
    expect(en).not.toContain("not run");
  });
});

describe("router", () => {
  const ctx = {} as StoryContext;
  const agent = (over: Partial<AgentRun>): AgentRun => ({
    name: "provenance",
    title: "Provenance",
    budgetMs: 30,
    applies: () => true,
    run: async () => [ok("archive_match", "supports_false", 0.9)],
    ...over,
  });

  it("records an agent that runs out of time as not checked", async () => {
    const slow = agent({ run: () => new Promise((r) => setTimeout(() => r([ok("archive_match", "supports_false", 0.9)]), 500)) });
    const r = await verifyStory(ctx, () => {}, [slow]);
    expect(r.agents[0].status).toBe("not_checked");
    expect(r.evidence.every((e) => e.strength === 0)).toBe(true);
    expect(r.verdict.abstained).toBe(true);
  });

  it("records a failing agent as an error, never a guess", async () => {
    const bad = agent({ run: async () => Promise.reject(new Error("boom")) });
    const r = await verifyStory(ctx, () => {}, [bad]);
    expect(r.agents[0].status).toBe("error");
    expect(r.evidence[0].reason).toContain("boom");
  });

  it("skips agents with nothing to look at and streams events in order", async () => {
    const types: string[] = [];
    await verifyStory(ctx, (e) => types.push(e.type), [agent({ applies: () => false }), agent({})]);
    expect(types[0]).toBe("plan");
    expect(types.at(-1)).toBe("verdict");
    expect(types.filter((t) => t === "start")).toHaveLength(1);
  });
});

describe("verdicts on the seed feed", () => {
  it("never decides wrong, and abstains only where a check is missing or nothing was found", async () => {
    const { seed, features: f, embeddings, truth } = loadSeedData();
    const archive = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/hash-index.json"), "utf8"));
    const factChecks = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/factchecks.json"), "utf8")).records;
    const e = new EchelonEngine(seed, f, embeddings);
    e.runAll();
    let wrong = 0;
    let right = 0;
    for (const s of e.narratives().filter((n) => n.entities.length && n.size >= 8)) {
      const st = e.clusterer.narratives.get(s.id)!;
      const want = truth.stories.find((x: { id: string }) => x.id === truth.storyOf[st.members[0].post.id])!.label;
      const journey = buildJourney(e.lineage(s.id)!, st.members.map((m) => m.post));
      const { verdict } = await verifyStory({ storyId: s.id, posts: st.members, journey, accounts: e.accounts, simStart: Date.parse(seed.simStart), archive, factChecks });
      if (verdict.label === want) right++;
      else if (!verdict.abstained) wrong++;
    }
    expect(wrong).toBe(0);
    expect(right).toBeGreaterThanOrEqual(13);
  });
});

describe("branch checks", () => {
  it("checks a new version alone: a genuine parent lends it no credibility", async () => {
    const { seed, features: f, embeddings } = loadSeedData();
    const archive = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/hash-index.json"), "utf8"));
    const factChecks = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/factchecks.json"), "utf8")).records;
    const e = new EchelonEngine(seed, f, embeddings);
    e.runAll();
    // A verified outlet's post stands in as the parent; the "upload" is a reworded child with no account.
    const parent = e.enginePostsOf([seed.posts.find((p) => p.authorId === "A-VelmoraChronicle")!.id])[0];
    const child = { ...parent, t: parent.t + 60_000, post: { ...parent.post, id: "U-test", authorId: "you", text: "A leopard was seen near the library tonight.", fromJudge: true } };
    const journey = buildJourney(
      { rootId: parent.post.id, edges: [{ parentId: parent.post.id, childId: "U-test", labels: ["recaption"], cost: 1, explicit: false }] },
      [parent.post, child.post],
    );
    const r = await verifyStory({ storyId: "branch", posts: [child], journey, accounts: e.accounts, simStart: Date.parse(seed.simStart), archive, factChecks });
    expect(r.evidence.find((x) => x.signal === "patient_zero")?.status).toBe("not_checked");
    expect(r.evidence.some((x) => x.direction === "supports_true")).toBe(false);
    expect(r.verdict.label).not.toBe("likely_authentic");
  });
});
