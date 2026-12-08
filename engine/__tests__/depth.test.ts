import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { coordinationScore } from "@/engine/coordination/score";
import { replayVerdicts } from "@/engine/router/timeline";
import { EchelonEngine } from "@/engine/runtime/engine";
import { loadSeedData, ROOT } from "@/scripts/lib/load";

const { seed, features, embeddings, truth } = loadSeedData();
const archive = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/hash-index.json"), "utf8"));
const factChecks = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/factchecks.json"), "utf8")).records;
const simStart = Date.parse(seed.simStart);
let e: EchelonEngine;
const storyOf = (id: string) => {
  const st = e.narratives().map((n) => e.clusterer.narratives.get(n.id)!).find((s) => truth.storyOf[s.members[0].post.id] === id);
  return st!;
};

beforeAll(() => {
  e = new EchelonEngine(seed, features, embeddings);
  e.runAll();
});

describe("coordination, all six signals", () => {
  it("computes every signal and finds the campaign's accounts", () => {
    const st = storyOf("S-C1");
    const r = coordinationScore(st.members, e.accounts, simStart);
    expect(r.signals.every((s) => s.value !== null)).toBe(true);
    expect(r.score).toBeGreaterThan(0.9);
    const planted = new Set(truth.stories.find((s: { id: string }) => s.id === "S-C1")!.campaignAccounts);
    const hit = r.suspects.filter((a) => planted.has(a)).length;
    expect(hit / r.suspects.length).toBeGreaterThan(0.8);
  });
  it("stays quiet on genuine stories", () => {
    for (const id of ["S-G1", "S-G4", "S-G5"]) expect(coordinationScore(storyOf(id).members, e.accounts, simStart).score).toBeLessThan(0.5);
  });
});

describe("timeline replay", () => {
  it("flags each campaign within 15 minutes and never flags genuine stories", async () => {
    for (const id of ["S-C1", "S-C2", "S-C3", "S-C4", "S-G1", "S-G4"]) {
      const st = storyOf(id);
      const { flagged } = await replayVerdicts(st.members, { storyId: id, accounts: e.accounts, simStart, archive, factChecks });
      const first = Math.min(...st.members.map((m) => m.t));
      if (id.startsWith("S-C")) {
        expect(flagged?.label).toBe("coordinated_campaign");
        expect(flagged!.t - first).toBeLessThanOrEqual(15 * 60_000);
      } else expect(flagged).toBeNull();
    }
  });
});

describe("API routes without keys fall back honestly", () => {
  beforeAll(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROQ_API_KEY;
  });
  const post = (body: unknown, ip: string) =>
    new Request("http://x/api", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) });

  it("explain recomputes the verdict and keeps the template", async () => {
    const { POST } = await import("@/app/api/explain/route");
    const ev = [{ id: "a", agent: "provenance", signal: "archive_match", value: 3, direction: "supports_false", strength: 0.9, status: "ok", reason: "Matches a 2019 photo.", artifacts: {}, postIds: [] }];
    const r = await (await POST(post({ evidence: ev }, "1.1.1.1"))).json();
    expect(r.source).toBe("template");
    expect(r.en.length).toBeGreaterThan(20);
    expect(r.note).toMatch(/no key set/);
  });
  it("rejects bad input and rate-limits", async () => {
    const { POST } = await import("@/app/api/analyze-text/route");
    expect((await POST(post({ text: "" }, "2.2.2.2"))).status).toBe(400);
    let last = 0;
    for (let i = 0; i < 22; i++) last = (await POST(post({ text: "The Kastrel Bay Bridge has collapsed this morning." }, "3.3.3.3"))).status;
    expect(last).toBe(429);
  });
  it("transcribe says not checked without a key", async () => {
    const { POST } = await import("@/app/api/transcribe/route");
    const form = new FormData();
    form.append("audio", new Blob([new Uint8Array(100)], { type: "audio/wav" }), "a.wav");
    const r = await (await POST(new Request("http://x/api", { method: "POST", body: form, headers: { "x-forwarded-for": "4.4.4.4" } }))).json();
    expect(r.text).toBeNull();
    expect(r.note).toMatch(/No Groq key/);
  });
});
