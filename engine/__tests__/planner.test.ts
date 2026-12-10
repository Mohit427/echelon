import { describe, expect, it } from "vitest";
import { runPlanner } from "../agent/planner";
import { ToolUnavailable, type ToolClient } from "../agent/tools";
import { contradiction, officialDenial } from "../claims/contradiction";
import { doubtsClaim } from "../claims/stance";
import { judge } from "../judge/judge";
import type { StoryContext } from "../agents/types";
import type { EnginePost } from "../narratives/features";

const vec = (...xs: number[]) => {
  const v = new Float32Array(8);
  xs.forEach((x, i) => (v[i] = x));
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
};
const post = (id: string, text: string, emb: Float32Array, media: { src: string; sha: string; type?: "image" | "audio" }[] = [], t = 0): EnginePost => ({
  post: { id, platform: "chirp", authorId: "a", createdAt: new Date(t).toISOString(), text, lang: "en", media: media.map((m, i) => ({ id: `${id}-m${i}`, type: m.type ?? "image", src: m.src, sha256: m.sha.padEnd(64, "0") })), parentId: null, relation: "none", forwardCount: 0 } as unknown as EnginePost["post"],
  f: { postId: id, embedding: emb, simhash: 0n, images: [], entities: [] },
  t,
});

const DENIAL = { postId: "o1", handle: "TownWater", text: "Town Water Board: tap supply in Elm Ward is safe and tested. Messages about poison are false.", embedding: vec(1, 0.1) };

describe("contradiction with officials", () => {
  it("reads official denials beyond the usual dispute words", () => {
    expect(officialDenial("Council: no demolition is planned in Elm Ward.")).toBeTruthy();
    expect(officialDenial("Schools Board: schools are open as usual. The notice is not ours.")).toBeTruthy();
    expect(officialDenial("Power returns to Elm Ward by 6 pm.")).toBeNull();
  });
  it("needs the same subject: close meaning and a shared content word, names counting once", () => {
    const claim = { postId: "p1", text: "Poison found in Elm Ward tap supply, do not drink!", embedding: vec(1, 0.12) };
    expect(contradiction([claim], [DENIAL])?.kind).toBe("refuted");
    const other = { postId: "p2", text: "Elm Ward market fair tonight, Elm Ward lights!", embedding: vec(1, 0.12) };
    expect(contradiction([other], [DENIAL])).toBeNull();
  });
  it("tells a doubting question from spreading", () => {
    expect(doubtsClaim("Is Quillon Rail really closing for a month?")).toBe(true);
    expect(doubtsClaim("क्या क्विलॉन रेल सच में बंद रहेगी?")).toBe(true);
    expect(doubtsClaim("Quillon Rail closes for a month. Share!")).toBe(false);
  });
});

describe("planner", () => {
  const tools = (over: Partial<ToolClient> = {}): ToolClient => ({
    provider: "test",
    nearDuplicate: async (q) => ({ matches: q.id.startsWith("b") ? [{ id: "a".padEnd(64, "0"), cosine: 0.97 }] : [], version: "t", ms: 1 }),
    aiImage: async () => ({ p_ai: 0.9, version: "t", ms: 1 }),
    ocr: async (src) => ({ text: src.includes("old") ? "Power returns to Elm Ward by 6 pm today" : "No power in Elm Ward for 5 days", words: 9, confidence: 90, version: "t", ms: 1 }),
    metadata: async () => ({ exif: {}, c2pa: { present: false }, version: "t", ms: 1 }),
    transcript: async () => {
      throw new ToolUnavailable("no speech model here");
    },
    ...over,
  });
  const ctx = (t: ToolClient | undefined, posts: EnginePost[]): StoryContext =>
    ({ storyId: "N-1", posts, journey: { steps: [] }, accounts: new Map(), simStart: 0, archive: [], factChecks: [], tools: t, namespace: "test", embed: async () => vec(0, 1), officials: () => [DENIAL] }) as unknown as StoryContext;

  it("chains tools, finds changed words in a near-copy, and shows the AI probe without counting it", async () => {
    const posts = [post("p1", "power update", vec(0, 1), [{ src: "old.jpg", sha: "a" }], 1), post("p2", "no power for days", vec(0, 1), [{ src: "new.jpg", sha: "b" }], 2)];
    const r = await runPlanner(ctx(tools(), posts));
    expect(r.trace.map((s) => s.tool)).toContain("near_duplicate");
    const changed = r.evidence.find((e) => e.signal === "image_text_changed");
    expect(changed?.direction).toBe("supports_false");
    expect(changed!.strength).toBeLessThan(1);
    const ai = r.evidence.filter((e) => e.signal === "ai_image_detector");
    expect(ai.every((e) => e.strength === 0 && e.direction === "neutral")).toBe(true);
  });
  it("records an unavailable tool as not checked, and finale checks as not checked", async () => {
    const posts = [post("p1", "voice note from the director", vec(0, 1), [{ src: "v.wav", sha: "c", type: "audio" }])];
    const r = await runPlanner(ctx(tools(), posts));
    expect(r.trace.find((s) => s.tool === "transcript")?.status).toBe("not_checked");
    expect(r.evidence.find((e) => e.signal === "synthetic_voice")?.status).toBe("not_checked");
  });
  it("without tools, media checks are not checked rather than guessed", async () => {
    const r = await runPlanner(ctx(undefined, [post("p1", "photo", vec(0, 1), [{ src: "x.jpg", sha: "d" }])]));
    expect(r.evidence.find((e) => e.signal === "tool_service")?.status).toBe("not_checked");
  });
});

describe("judge with nothing found", () => {
  it("asks a person instead of leaning on the base rate", () => {
    const v = judge([]);
    expect(v.abstained).toBe(true);
    expect(v.label).toBe("unverified");
  });
});
