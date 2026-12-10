import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Account, Post } from "../contracts";
import { simhash64 } from "../fingerprint";
import { groupMarkers } from "../hooks/batch";
import { buildJourney } from "../lineage/journey";
import { EntityLinker } from "../narratives/entities";
import { verifyStory } from "../router/router";
import { EchelonEngine } from "../runtime/engine";
import { dequantizeRow } from "../util/quant";
import { GAZETTEER } from "../../simulator/world";
import { parseBatch, parseCsv } from "../../lib/batch";
import { loadSeedData, ROOT } from "../../scripts/lib/load";

describe("parseBatch", () => {
  it("reads quoted CSV fields with commas, quotes and newlines", () => {
    expect(parseCsv('a,b\n"x, ""y""\nz",2\n')).toEqual([["a", "b"], ['x, "y"\nz', "2"]]);
  });
  it("accepts aliases, HH:MM times and JSON, and explains what it skips", () => {
    const csv = "Post,Handle,Timestamp,App\nhello Velmora,@a,08:14,whatsapp\n,b,08:15,chirp\nhi,c,soon,chirp\nhey,d,08:16,myspace\n";
    const r = parseBatch(csv, "x.csv", new Date("2026-12-09T00:00:00Z"));
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ account: "a", platform: "relay", t: Date.parse("2026-12-09T08:14:00+05:30") });
    expect(r.skipped.map((s) => s.row)).toEqual([3, 4, 5]);
    expect(parseBatch(JSON.stringify({ posts: [{ text: "x", account: "y", time: "2026-12-09T08:00:00Z" }] })).rows).toHaveLength(1);
  });
  it("parses both sample files completely", () => {
    for (const f of ["coordinated-campaign.csv", "genuine-news.csv"]) {
      const r = parseBatch(fs.readFileSync(path.join(ROOT, "public/samples", f), "utf8"), f);
      expect(r.skipped).toEqual([]);
      expect(r.rows.length).toBeGreaterThan(10);
    }
  });
});

// The samples, ingested offline the way the worker does it, must get the verdicts they illustrate.
describe("batch uploads through the engine, offline", () => {
  const run = async (file: string) => {
    const { seed, features, embeddings } = loadSeedData();
    const e = new EchelonEngine(seed, features, embeddings);
    e.runAll();
    const simStart = Date.parse(seed.simStart);
    const simEnd = Date.parse(seed.simEnd);
    const linker = new EntityLinker(GAZETTEER);
    const nameWords = new Set(GAZETTEER.filter((g) => g.kind !== "topic").flatMap((g) => g.forms.flatMap((f) => f.toLowerCase().split(/\s+/))));
    const { rows } = parseBatch(fs.readFileSync(path.join(ROOT, "public/samples", file), "utf8"), file);
    const offset = simEnd + 60_000 - rows[0].t;
    const ids = new Map<string, string>();
    for (const r of rows) {
      if (ids.has(r.account)) continue;
      const id = `B-a${ids.size + 1}`;
      ids.set(r.account, id);
      const a: Account = { id, platform: r.platform, handle: r.account, displayName: r.account, createdAt: new Date(r.accountCreated! + offset).toISOString(), followers: r.followers ?? 0, postsTotal: 0, verified: r.verified, bio: "" };
      e.accounts.set(id, a);
    }
    const vecs = groupMarkers(rows.map((r) => r.text), linker, nameWords, 384);
    const landed = new Set<string>();
    rows.forEach((r, i) => {
      const post: Post = { id: `B-${i}`, platform: r.platform, authorId: ids.get(r.account)!, createdAt: new Date(r.t + offset).toISOString(), text: r.text, lang: "en", media: [], parentId: null, relation: r.relation, forwardCount: 0, fromJudge: true };
      landed.add(e.ingestExternal(post, { postId: post.id, embedding: vecs[i], simhash: simhash64(r.text), images: [], entities: linker.link(r.text) }).assignment.narrativeId);
    });
    const stories = new Set([...landed].map((n) => e.clusterer.resolve(n)));
    const id = [...stories][0];
    const st = e.clusterer.narratives.get(id)!;
    const factChecks = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/factchecks.json"), "utf8")).records;
    const r = await verifyStory({ storyId: id, posts: st.members, journey: buildJourney(e.lineage(id)!, st.members.map((m) => m.post)), accounts: e.accounts, simStart, archive: [], factChecks });
    return { stories: stories.size, members: st.members.length, rows: rows.length, verdict: r.verdict, evidence: r.evidence };
  };

  it("a coordinated campaign forms one new story and is called a coordinated campaign", { timeout: 60_000 }, async () => {
    const r = await run("coordinated-campaign.csv");
    expect(r.stories).toBe(1);
    expect(r.members).toBe(r.rows);
    expect(r.verdict.label).toBe("coordinated_campaign");
  });
  it("two different claims in one batch stay two stories", () => {
    const linker = new EntityLinker(GAZETTEER);
    const nameWords = new Set(GAZETTEER.filter((g) => g.kind !== "topic").flatMap((g) => g.forms.flatMap((f) => f.toLowerCase().split(/\s+/))));
    const texts = ["coordinated-campaign.csv", "genuine-news.csv"].flatMap((f) => parseBatch(fs.readFileSync(path.join(ROOT, "public/samples", f), "utf8"), f).rows.map((r) => r.text));
    expect(new Set(groupMarkers(texts, linker, nameWords, 384)).size).toBe(2);
  });
  it("genuine news from established accounts forms one story and is likely authentic", { timeout: 60_000 }, async () => {
    const r = await run("genuine-news.csv");
    expect(r.stories).toBe(1);
    expect(r.members).toBe(r.rows);
    expect(r.verdict.label).toBe("likely_authentic");
  });
});

describe("batch posts about something else do not ride a shared name into a story", () => {
  // Bug: the bulldozer campaign CSV (Velmora Municipal Corporation, Tannery Road) merged into the
  // schools story, and the bus-shelter CSV (Harbour Road) into the half-marathon story, through one
  // shared name and e5's high baseline similarity. Vectors are the real model's, stored as a fixture.
  const fx = JSON.parse(fs.readFileSync(path.join(ROOT, "engine/__tests__/fixtures/sample-vectors.json"), "utf8")) as { dim: number; scale: number; texts: string[]; data: string };
  const q = new Int8Array(Buffer.from(fx.data, "base64"));
  const vecOf = (text: string) => dequantizeRow(q, fx.texts.indexOf(text), fx.dim, fx.scale);
  const { seed, features, embeddings, truth } = loadSeedData();
  const linker = new EntityLinker(GAZETTEER);

  for (const f of ["coordinated-campaign.csv", "genuine-news.csv"]) {
    it(`${f} forms a story of its own`, () => {
      const engine = new EchelonEngine(seed, features, embeddings);
      engine.runAll();
      const rows = parseBatch(fs.readFileSync(path.join(ROOT, "public/samples", f), "utf8"), f).rows;
      const offset = Date.parse(seed.simEnd) + 60_000 - rows[0].t;
      const landed = rows.map((r, i) => {
        const post: Post = { id: `B-${i}`, platform: r.platform, authorId: `B-${r.account}`, createdAt: new Date(r.t + offset).toISOString(), text: r.text, lang: "en", media: [], parentId: null, relation: r.relation, forwardCount: 0, fromJudge: true };
        return engine.ingestExternal(post, { postId: post.id, embedding: vecOf(r.text), simhash: simhash64(r.text), images: [], entities: linker.link(r.text) }).assignment.narrativeId;
      });
      const stories = new Set(landed.map((id) => engine.clusterer.resolve(id)));
      expect(stories.size).toBe(1);
      const members = engine.clusterer.narratives.get([...stories][0])!.members;
      expect(members.filter((m) => truth.storyOf[m.post.id])).toEqual([]);
      expect(members).toHaveLength(rows.length);
    });
  }
});
