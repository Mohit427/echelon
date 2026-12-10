import { describe, expect, it } from "vitest";
import { Evidence, Narrative, Post } from "../contracts";
import { EchelonEngine } from "../runtime/engine";
import { generateSeed } from "../../simulator/generate";
import { loadSeedData, ROOT } from "../../scripts/lib/load";
import fs from "node:fs";

describe("Evidence contract", () => {
  const base = {
    id: "E-1",
    agent: "media_forensics" as const,
    signal: "face_swap",
    value: null,
    direction: "neutral" as const,
    strength: 0,
    status: "not_checked" as const,
    reason: "Face-swap detection is not available in Round 1",
    postIds: ["P-0001"],
  };
  it("accepts an honest not_checked record", () => expect(Evidence.parse(base).status).toBe("not_checked"));
  it("rejects a not_checked record that still carries weight", () => {
    expect(() => Evidence.parse({ ...base, strength: 0.4 })).toThrow();
    expect(() => Evidence.parse({ ...base, direction: "supports_false" })).toThrow();
  });
});

describe("seed data", () => {
  it("every post satisfies the Post contract", () => {
    const { seed } = loadSeedData();
    expect(seed.posts).toHaveLength(1500);
    for (const p of seed.posts) Post.parse(p);
  });

  it("the generator is deterministic", () => {
    const manifest = JSON.parse(fs.readFileSync(ROOT + "/public/data/media-manifest.json", "utf8"));
    const a = generateSeed(20271, manifest);
    const b = generateSeed(20271, manifest);
    expect(JSON.stringify(a.feed)).toBe(JSON.stringify(b.feed));
    expect(JSON.stringify(a.feed.posts)).toBe(JSON.stringify(loadSeedData().seed.posts));
  });

  it("engine narratives satisfy the Narrative contract", () => {
    const { seed, features, embeddings } = loadSeedData();
    const engine = new EchelonEngine(seed, features, embeddings);
    engine.runAll();
    for (const s of engine.narratives().slice(0, 10)) Narrative.parse(engine.narrative(s.id));
  });
});

describe("the call over the verdict kinds", () => {
  it("maps every kind to one of four calls, and abstaining always needs a human", async () => {
    const { callOf } = await import("../contracts/call");
    const { VerdictLabel } = await import("../contracts/verdict");
    expect(callOf("coordinated_campaign", false)).toBe("fake");
    expect(callOf("synthetic_media", false)).toBe("fake");
    expect(callOf("manipulated_media", false)).toBe("fake");
    expect(callOf("false_claim", false)).toBe("fake");
    expect(callOf("false_claim", false, "misleading")).toBe("misleading");
    expect(callOf("missing_context", false)).toBe("misleading");
    expect(callOf("likely_authentic", false)).toBe("looks_real");
    expect(callOf("unverified", false)).toBe("needs_human");
    for (const l of VerdictLabel.options) expect(callOf(l, true)).toBe("needs_human");
  });
});
