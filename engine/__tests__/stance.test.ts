import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { claimCheck } from "../agents/agents";
import type { StoryContext } from "../agents/types";
import { readStance } from "../claims/stance";
import type { Evidence } from "../contracts";
import { buildJourney } from "../lineage/journey";
import type { EnginePost } from "../narratives/features";
import { EchelonEngine } from "../runtime/engine";
import { loadSeedData, ROOT } from "../../scripts/lib/load";

describe("readStance", () => {
  it.each([
    ["This Water Board poison message is FAKE. Do not forward.", "refutes"],
    ["Fact check: the boats photo is an old photo from 2019", "refutes"],
    ["Kastrel Bay पानी में ज़हर की खबर फर्जी है", "refutes"],
    ["Rumour that Velmora Metro is shutting down, ignore this message", "refutes"],
    ["Is it true that Velmora Water Board found poison in the supply?", "discusses"],
    ["क्या यह सच है कि टाइडवेल की दवा खराब है?", "discusses"],
    ["URGENT: Velmora Water Board found chemical poison. Do NOT drink tap water!", "repeats"],
    ["This is NOT fake, my cousin works at the Water Board. Don't drink the water", "repeats"],
    ["Is the Ashvali library open today", "repeats"],
  ])("%s → %s", (text, want) => {
    expect(readStance(text).stance).toBe(want);
  });
});

// A debunk carries the same words as its fake; Claim Check must not score it as spreading the fake.
describe("Claim Check with stance", () => {
  let base: Omit<StoryContext, "posts" | "journey" | "storyId">;
  let water: EnginePost;
  beforeAll(() => {
    const { seed, features, embeddings } = loadSeedData();
    const e = new EchelonEngine(seed, features, embeddings);
    const factChecks = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/factchecks.json"), "utf8")).records;
    base = { accounts: e.accounts, simStart: Date.parse(seed.simStart), archive: [], factChecks };
    water = e.enginePostsOf(e.posts.filter((p) => p.text.startsWith("URGENT: Velmora Water Board")).map((p) => p.id))[0];
  });
  const run = async (text: string) => {
    const p: EnginePost = { ...water, post: { ...water.post, id: "U-1", text } };
    const ctx = { ...base, storyId: "N-test", posts: [p], journey: buildJourney({ rootId: "U-1", edges: [] }, [p.post]) } as StoryContext;
    const ev: Evidence[] = await claimCheck.run(ctx, () => {});
    return ev.find((x) => x.signal === "fact_check_match")!;
  };

  it("counts the fake against it", async () => {
    const m = await run(water.post.text);
    expect(m.direction).toBe("supports_false");
    expect(m.artifacts.stance).toBe("repeats");
  });
  it("counts a debunk of the same fake for it", async () => {
    const m = await run(`FAKE NEWS, please ignore: ${water.post.text}`);
    expect(m.direction).toBe("supports_true");
    expect(m.artifacts.stance).toBe("refutes");
  });
  it("counts a question for less than a statement", async () => {
    const stated = await run(water.post.text);
    const asked = await run(`Is it true? ${water.post.text}`);
    expect(asked.direction).toBe("supports_false");
    expect(asked.strength).toBeLessThan(stated.strength);
  });
});
