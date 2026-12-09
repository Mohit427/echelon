import { describe, expect, it } from "vitest";
import { claimCheck } from "../agents/agents";
import type { StoryContext } from "../agents/types";
import { queriesFor, ratingOf, relevantChecks, type LiveFactCheck } from "../claims/live";
import { judge } from "../judge/judge";
import { buildJourney } from "../lineage/journey";
import type { EnginePost } from "../narratives/features";

const rec = (claim: string, rating: string, extra: Partial<LiveFactCheck> = {}): LiveFactCheck => ({
  claim,
  rating,
  claimant: null,
  claimDate: null,
  publisher: "A Fact Checker",
  site: null,
  url: `https://example.org/${encodeURIComponent(claim.slice(0, 20))}`,
  title: null,
  reviewDate: "2024-05-01T00:00:00Z",
  lang: "en",
  ...extra,
});

describe("ratingOf", () => {
  it.each([
    ["False", "false"],
    ["Pants on Fire", "false"],
    ["Mostly False", "false"],
    ["fake", "false"],
    ["फर्जी", "false"],
    ["Partly false", "misleading"],
    ["Missing context", "misleading"],
    ["Half True", "misleading"],
    ["भ्रामक", "misleading"],
    ["True", "true"],
    ["Correct", "true"],
    ["Unproven", null],
    ["Explainer", null],
  ])("%s → %s", (t, want) => expect(ratingOf(t)).toBe(want));
});

describe("queriesFor", () => {
  it("searches content words first, without urgency noise or emoji", () => {
    const q = queriesFor("URGENT: 5G towers are spreading coronavirus, switch off your phones at night! Share with family 🚨");
    expect(q[0]).toBe("5G towers spreading coronavirus switch off phones night");
    expect(q.length).toBeGreaterThan(1);
  });
});

describe("relevantChecks", () => {
  const unit = (dims: number[]) => {
    const v = new Float32Array(4);
    dims.forEach((x, i) => (v[i] = x));
    const n = Math.hypot(...v);
    return v.map((x) => x / n);
  };
  it("by meaning: keeps close records, drops off-topic ones, closest first", () => {
    const post = { text: "Drinking hot water with lemon kills the coronavirus", embedding: unit([1, 0, 0, 0]) };
    const m = relevantChecks(post, [
      { ...rec("Lemon and warm water prevents coronavirus", "False"), embedding: unit([1, 0.3, 0, 0]) }, // cos 0.958
      { ...rec("Israel has no coronavirus deaths because of lemon", "False"), embedding: unit([1, 0.55, 0, 0]) }, // cos 0.876
    ]);
    expect(m.map((x) => x.claim)).toEqual(["Lemon and warm water prevents coronavirus"]);
    expect(m[0].by).toBe("meaning");
  });
  it("without meaning: needs most of the record's claim words", () => {
    const post = { text: "NASA confirms the earth will go dark for six days in December", embedding: null };
    const m = relevantChecks(post, [rec("NASA confirms earth will go dark for 6 days in December", "Pants on Fire"), rec("NASA budget cut in December", "True")]);
    expect(m).toHaveLength(1);
    expect(m[0].by).toBe("words");
  });
});

describe("Claim Check and the judge with a live fact-check", () => {
  const post = (text: string): EnginePost => ({
    post: { id: "U-1", platform: "relay", authorId: "you", createdAt: "2026-12-09T07:00:00Z", text, lang: "en", media: [], parentId: null, relation: "none", forwardCount: 0, fromJudge: true },
    t: 0,
    f: { postId: "U-1", embedding: new Float32Array(384), simhash: 0n, images: [], entities: [] },
  });
  const run = async (text: string) => {
    const p = post(text);
    const ctx: StoryContext = {
      storyId: "N-x",
      posts: [p],
      journey: buildJourney({ rootId: "U-1", edges: [] }, [p.post]),
      accounts: new Map(),
      simStart: 0,
      archive: [],
      factChecks: [],
      live: { status: "ok", postId: "U-1", searched: 3, note: null, matches: relevantChecks({ text, embedding: null }, [rec("NASA confirms earth will go dark for 6 days in December", "Pants on Fire")]) },
    };
    const ev = await claimCheck.run(ctx, () => {});
    return { live: ev.find((e) => e.signal === "live_fact_check")!, verdict: judge(ev) };
  };

  it("a post repeating a claim fact-checkers rated false is called fact-checked false", async () => {
    const r = await run("NASA confirms the earth will go dark for six days in December");
    expect(r.live.direction).toBe("supports_false");
    expect(r.live.artifacts.source?.url).toMatch(/^https:/);
    expect(r.verdict.label).toBe("false_claim");
  });
  it("a post debunking it agrees with the fact-check", async () => {
    const r = await run("FAKE: NASA confirms the earth will go dark for six days in December. Not true.");
    expect(r.live.direction).toBe("supports_true");
    expect(r.verdict.label).not.toBe("false_claim");
  });
  it("when the search is not set up, it is not checked and carries no weight", async () => {
    const p = post("anything");
    const ev = await claimCheck.run({ storyId: "N-x", posts: [p], journey: buildJourney({ rootId: "U-1", edges: [] }, [p.post]), accounts: new Map(), simStart: 0, archive: [], factChecks: [], live: { status: "unavailable", postId: "U-1", searched: 0, matches: [], note: "not set up" } }, () => {});
    expect(ev.find((e) => e.signal === "live_fact_check")!.status).toBe("not_checked");
  });
});
