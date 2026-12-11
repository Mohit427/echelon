import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkVersion, indexStory, type CityCheck } from "../city/run";
import { EchelonEngine } from "../runtime/engine";

const read = (f: string) => fs.readFileSync(path.resolve(import.meta.dirname, "../../public/data", f));
const json = (f: string) => JSON.parse(read(f).toString());

async function city() {
  const seed = json("seed.json");
  const engine = new EchelonEngine(seed, json("features.json"), new Int8Array(new Uint8Array(read("embeddings.bin")).buffer));
  engine.runAll();
  const officials = engine.enginePostsOf(engine.posts.filter((p) => engine.accounts.get(p.authorId)?.verified).map((p) => p.id));
  const base = { accounts: engine.accounts, simStart: Date.parse(seed.simStart), archive: json("hash-index.json") };
  const stories = engine
    .narratives()
    .filter((n) => {
      const st = engine.clusterer.narratives.get(n.id)!;
      return st.status !== "merged" && st.members.length >= 8 && st.entityCounts.size > 0;
    })
    .map((n) => {
      const posts = engine.enginePostsOf(engine.narrative(n.id)!.memberIds);
      return { ...indexStory(n.id, posts), posts };
    });
  return { stories, officials, base };
}

describe("city run", () => {
  it("never calls an official story's first post fake, and flags the cropped and stamped fishing-boat versions", async () => {
    const { stories, officials, base } = await city();
    for (const s of stories) {
      const done = new Map<string, CityCheck>();
      const lines: string[] = [];
      for (const v of s.story.versions) {
        const input = { version: v, story: s.posts, versionOf: s.versionOf, officials, parent: v.from ? done.get(v.from) : null };
        const c = await checkVersion({ ...input, at: v.due }, base);
        done.set(v.id, c);
        const later = v.again ? await checkVersion({ ...input, at: v.again }, base) : null;
        lines.push(`${v.changes.join("+") || "first"}:${c.call}/${c.result.verdict.label}${later && later.call !== c.call ? `->${later.call}/${later.result.verdict.label}` : ""}`);
      }
      const head = s.posts.find((p) => p.post.id === s.story.postIds[0])!;
      console.log(s.story.id, s.story.claim.slice(0, 45), "=>", lines.join(" ; "));
      if (base.accounts.get(head.post.authorId)?.verified) expect(done.get(s.story.versions[0].id)!.call).not.toBe("fake");
      if (s.story.claim.startsWith("All 40 fishing boats")) expect([...done.values()].filter((c) => c.call === "fake").length).toBeGreaterThanOrEqual(2);
    }
  }, 120_000);
});
