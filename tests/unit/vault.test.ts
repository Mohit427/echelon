import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { STILLS, stillSrc } from "@/components/vault/stillFrames";
import story from "@/data/vault-story.json";
import verdictEval from "@/data/verdict-eval.json";

describe("The Vault's numbers come from the demo feed", () => {
  it("counts the same posts and accounts everywhere", () => {
    const { posts } = JSON.parse(fs.readFileSync("public/data/seed.json", "utf8")) as { posts: unknown[] };
    expect(story.posts).toBeLessThan(posts.length);
    expect(story.postsPerBin.reduce((a, b) => a + b, 0)).toBe(story.posts);
    expect(story.accountAges.length).toBeLessThanOrEqual(story.posts);
  });

  it("traces every version back to one first post", () => {
    expect(story.parents.filter((p) => p === -1)).toHaveLength(1);
    // A version's parent always comes before it, so every chain ends at the first post.
    story.parents.forEach((p, i) => expect(p).toBeLessThan(i));
  });

  it("supports what the page says in words", () => {
    expect(story.pictureEdited).toBe(false);
    expect(story.pictureInArchive).toBe(false);
    expect(story.verdict.label).toBe("coordinated_campaign");
    expect(verdictEval.rows.find((r) => r.narrative === story.storyId)?.verdict).toBe("coordinated_campaign");
    expect(verdictEval.rows.filter((r) => r.abstained)).toHaveLength(verdictEval.abstained);
  });

  it("has a still image, wide and tall, for every place it falls back to", () => {
    for (const at of STILLS) for (const shape of ["land", "port"] as const) expect(fs.existsSync(`public${stillSrc(at, shape)}`)).toBe(true);
  });
});
