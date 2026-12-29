import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { absorb } from "../hooks/absorb";
import { buildBriefing, briefingStory, shortClaim, type BriefingStory } from "../hooks/briefing";
import { forwarderPath, forwarderStory } from "../hooks/forwarder";
import { matchToStory } from "../hooks/match";
import { addUrgency, changeDate, changePlace, hindiFromStory, shuffleSentences, swapBrand } from "../hooks/mutations";
import { buildJourney } from "../lineage/journey";
import { DEFAULT_CLUSTER_CONFIG, NarrativeClusterer } from "../narratives/cluster";
import { verifyStory } from "../router/router";
import { pointOf, replayVerdicts } from "../router/timeline";
import { EchelonEngine } from "../runtime/engine";
import { GAZETTEER } from "../../simulator/world";
import { RELAY_GROUPS } from "../../simulator/groups";
import { loadSeedData, ROOT } from "../../scripts/lib/load";
import { ep } from "./helpers";

const cfg = { ...DEFAULT_CLUSTER_CONFIG, cosFloor: 0.5, cosCeil: 0.95, mergeEvery: 1000 };

describe("matchToStory", () => {
  function story() {
    const c = new NarrativeClusterer(cfg);
    const a = c.ingest(ep({ text: "Velmora Metro will shut for a month from Monday and then triple its fares", axis: 2, minute: 1, entities: ["org:metro"] })).assignment;
    c.ingest(ep({ text: "Velmora Metro will shut for a month from Monday and then triple its fares!!", axis: 2, wobble: 0.05, minute: 5, entities: ["org:metro"] }));
    c.ingest(ep({ text: "Metro shutting for a month from Monday, fares tripled after that", axis: 2, wobble: 0.08, minute: 9, entities: ["org:metro"] }));
    return { c, n: c.narratives.get(a.narrativeId)! };
  }

  it("uses the clusterer's own score and never joins the story", () => {
    const { c, n } = story();
    const input = ep({ text: "Velmora Metro will shut for a month from Monday and then triple its fares", axis: 2, minute: 30, entities: ["org:metro"] });
    const before = n.members.length;
    const m = matchToStory(c, n, input, { hasEmbedding: true });
    expect(m.total).toBeCloseTo(c.score(input, n).total, 10);
    expect(n.members.length).toBe(before);
    expect(m.band).toBe("same");
    expect(m.signals.text.score).toBe(1);
    expect(m.parentPostId).not.toBeNull();
  });

  it("calls a translated copy a mutated version, with the change label", () => {
    const { c, n } = story();
    const input = ep({ text: "वेलमोरा मेट्रो सोमवार से एक महीने बंद रहेगी और फिर किराया तीन गुना होगा", axis: 2, wobble: 0.04, lang: "hi", minute: 30, entities: ["org:metro"] });
    const m = matchToStory(c, n, input, { hasEmbedding: true });
    expect(m.band).toBe("mutated");
    expect(m.changes).toContain("translation");
  });

  it("calls an unrelated claim a new story, and marks unchecked signals", () => {
    const { c, n } = story();
    const input = ep({ text: "The Mariners won the Coastal Cup final last night", axis: 9, minute: 30 });
    const m = matchToStory(c, n, input, { hasEmbedding: false, embeddingNote: "model not loaded" });
    expect(m.band).toBe("new");
    expect(m.signals.meaning).toEqual({ score: 0, status: "not_checked", note: "model not loaded" });
    expect(m.signals.image.status).toBe("not_checked");
    expect(m.total).toBeLessThan(m.joinThreshold);
  });
});

describe("mutations", () => {
  it("are deterministic real edits", () => {
    expect(changeDate("Schools closed on Monday").text).toBe("Schools closed on Friday");
    expect(changeDate("Do not drink the water today").text).toBe("Do not drink the water tomorrow");
    expect(changeDate("No date here").text).toBe("From Friday: No date here");
    expect(swapBrand("Velmora Water Board is hiding it", GAZETTEER).text).toBe("Northgate Power is hiding it");
    expect(swapBrand("नहीं", GAZETTEER).changed).toBe(false);
    expect(changePlace("Boats missing off Old Port", GAZETTEER).text).toBe("Boats missing off Velmora Junction");
    expect(addUrgency("Water is poisoned.").text).toBe("URGENT!! Water is poisoned. Share before they delete it!!");
    expect(shuffleSentences("One. Two. Three.").text).toBe("Three. One. Two.");
    expect(hindiFromStory([{ lang: "en", text: "a", t: 1 }])).toBeNull();
    expect(hindiFromStory([{ lang: "hi", text: "ख", t: 5 }, { lang: "hi", text: "क", t: 2 }])!.text).toBe("क");
  });
});

describe("absorb", () => {
  it("reads counter changes and version numbers from the story before and after", () => {
    const journey = {
      steps: [
        { id: "a:chirp", versionId: "a", platform: "chirp", firstPostId: "a", postIds: ["a", "b"], accounts: 2, langs: ["en"], firstT: 1, lastT: 2, parent: null, via: { kind: "origin" }, depth: 0 },
        { id: "y:relay", versionId: "y", platform: "relay", firstPostId: "y", postIds: ["y"], accounts: 1, langs: ["hi"], firstT: 9, lastT: 9, parent: "a:chirp", via: { kind: "change", labels: ["translation"] }, depth: 1 },
      ],
    } as unknown as Parameters<typeof absorb>[0]["journey"];
    const r = absorb({
      postId: "y",
      storyId: "N-1",
      kind: "joined",
      outcome: "reverified",
      change: ["translation"],
      score: 0.8,
      before: { posts: 2, accounts: 2, versions: 1, platforms: ["chirp"] },
      after: { posts: 3, accounts: 3, versions: 2, platforms: ["chirp", "relay"] },
      journey,
      parentPostId: "b",
    });
    expect(r).toMatchObject({ kind: "joined", parentStepId: "a:chirp", parentVersion: 1, stepId: "y:relay", version: 2, newVersion: true, verdict: "reverified" });
    expect(r.deltas).toEqual({ posts: 1, accounts: 1, versions: 1, platforms: ["relay"] });
  });
});

describe("briefing and forwarder on the seed feed", () => {
  const stories: BriefingStory[] = [];
  const finished: BriefingStory[] = [];
  let simStart = 0;
  let simEnd = 0;
  const forwarder: Record<string, ReturnType<typeof forwarderStory>> = {};

  beforeAll(async () => {
    const { seed, features, embeddings } = loadSeedData();
    const archive = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/hash-index.json"), "utf8"));
    const factChecks = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/factchecks.json"), "utf8")).records;
    const e = new EchelonEngine(seed, features, embeddings);
    simStart = Date.parse(seed.simStart);
    simEnd = Date.parse(seed.simEnd);
    // As the worker does: read the morning in ten-minute slices, noting when each story was spotted.
    const promotedAt = new Map<string, number>();
    for (let t = simStart + 600_000; ; t += 600_000) {
      for (const ev of e.advanceTo(Math.min(t, simEnd))) if (ev.type === "promoted") promotedAt.set(ev.narrativeId, ev.t);
      if (t >= simEnd) break;
    }
    e.runAll();
    for (const s of e.narratives().filter((n) => n.entities.length && n.size >= 8)) {
      const members = e.clusterer.narratives.get(s.id)!.members;
      const posts = members.map((m) => m.post);
      const journey = buildJourney(e.lineage(s.id)!, posts);
      let spottedT: number | null = null;
      for (const [nid, t] of promotedAt) if (e.clusterer.resolve(nid) === s.id && (spottedT === null || t < spottedT)) spottedT = t;
      const { points, flagged } = await replayVerdicts(members, { storyId: s.id, accounts: e.accounts, simStart, archive, factChecks });
      stories.push(briefingStory(s.id, s.claim, posts, journey, spottedT, points));
      const r = await verifyStory({ storyId: s.id, posts: members, journey, accounts: e.accounts, simStart, archive, factChecks });
      finished.push(briefingStory(s.id, s.claim, posts, journey, spottedT, [pointOf(journey.lastT, posts.length, r.verdict, r.evidence)]));
      forwarder[s.id] = forwarderStory(posts, journey, flagged?.t ?? null, flagged?.label ?? null);
    }
  }, 180_000);

  it("writes the same three sentences at the end of the morning", () => {
    const b = buildBriefing(stories, simEnd);
    expect(b.sentences).toHaveLength(3);
    expect(b.counts.stories).toBe(17);
    expect(b.sentences.map((s) => s.text)).toMatchSnapshot();
  });

  it("needs no replay once the morning is over", () => {
    expect(buildBriefing(finished, simEnd)).toEqual(buildBriefing(stories, simEnd));
  });

  it("only knows what the engine had seen at the time", () => {
    const early = buildBriefing(stories, simStart + 30 * 60_000);
    expect(early.counts.stories).toBeLessThan(17);
    expect(buildBriefing(stories, simStart).sentences.at(-1)!.text).toMatch(/No stories yet/);
  });

  it("catches a campaign at a real hop and never catches a genuine story", () => {
    const camp = Object.values(forwarder).filter((f) => f.flaggedLabel === "coordinated_campaign");
    expect(camp.length).toBeGreaterThan(0);
    // Campaigns are flagged once about 16 posts exist, so the catch lands around hop 5: all six groups are in play.
    const groups = RELAY_GROUPS;
    for (const f of camp) {
      const p = forwarderPath(f, groups);
      expect(p.catchHop).not.toBeNull();
      expect(p.hops[p.catchHop! - 1].t).toBeGreaterThanOrEqual(f.flaggedT!);
      if (p.catchHop! > 1) expect(p.hops[p.catchHop! - 2].t).toBeLessThan(f.flaggedT!);
      expect(p.totalReach).toBe(groups.reduce((a, g) => a + g.members, 0));
    }
    const genuine = Object.values(forwarder).filter((f) => f.flaggedT === null);
    for (const f of genuine) expect(forwarderPath(f, groups).catchHop).toBeNull();
  });

  it("shortens claims for quoting", () => {
    expect(shortClaim("URGENT: Velmora Water Board has found chemical poison in the Kastrel Bay supply. Do NOT drink")).toBe(
      "Velmora Water Board has found chemical poison in the Kastrel Bay supply",
    );
  });
});
