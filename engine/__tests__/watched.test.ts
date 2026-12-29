import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { deniesClaim } from "../claims/denial";
import { callOf } from "../contracts/call";
import { simhash64 } from "../fingerprint";
import { borrowMeaning } from "../hooks/borrow";
import { headlineOf, type Headline } from "../hooks/headline";
import { findWatched, type WatchedStory } from "../hooks/lookup";
import { matchToStory } from "../hooks/match";
import { buildJourney } from "../lineage/journey";
import { EntityLinker } from "../narratives/entities";
import type { EnginePost } from "../narratives/features";
import { verifyStory } from "../router/router";
import { EchelonEngine } from "../runtime/engine";
import { GAZETTEER } from "../../simulator/world";
import { loadSeedData, ROOT } from "../../scripts/lib/load";

const FAKE_WATER = "URGENT: Velmora Water Board has found chemical poison in the Kastrel Bay supply. Do NOT drink tap water today. Share with family!";

describe("stories already watched", () => {
  let engine: EchelonEngine;
  let all: EnginePost[];
  const stories: WatchedStory[] = [];
  const heads = new Map<string, { h: Headline; text: string; first: string; call: string }>();
  const linker = new EntityLinker(GAZETTEER);
  const nameWords = new Set(GAZETTEER.filter((g) => g.kind !== "topic").flatMap((g) => g.forms.flatMap((f) => f.toLowerCase().split(/\s+/))));

  beforeAll(async () => {
    const { seed, features, embeddings } = loadSeedData();
    const archive = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/hash-index.json"), "utf8"));
    const factChecks = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/factchecks.json"), "utf8")).records;
    engine = new EchelonEngine(seed, features, embeddings);
    engine.runAll();
    all = engine.enginePostsOf(engine.posts.map((p) => p.id));
    for (const s of engine.narratives().filter((n) => n.entities.length && n.size >= 8)) {
      const state = engine.clusterer.narratives.get(s.id)!;
      const posts = state.members.map((m) => m.post);
      const journey = buildJourney(engine.lineage(s.id)!, posts);
      const r = await verifyStory({ storyId: s.id, posts: state.members, journey, accounts: engine.accounts, simStart: Date.parse(seed.simStart), archive, factChecks });
      const h = headlineOf(journey, posts, r.verdict, r.evidence);
      const textOf = (id: string) => posts.find((p) => p.id === id)!.text;
      stories.push({ id: s.id, state, journey, misleadingVersions: h.misleadingVersions });
      heads.set(s.id, { h, text: textOf(h.postId), first: textOf(journey.rootPostId), call: callOf(r.verdict.label, r.verdict.abstained) });
    }
  }, 60_000);

  const input = (text: string) => {
    const entities = linker.link(text);
    const borrowed = borrowMeaning({ text, simhash: simhash64(text), entities }, all, { nameWords });
    const post: EnginePost = {
      t: Date.parse("2026-12-08T00:00:00Z"),
      post: { id: "q", platform: "relay", authorId: "you", createdAt: "2026-12-08T00:00:00Z", text, lang: /[ऀ-ॿ]/.test(text) ? "hi" : "en", media: [], parentId: null, relation: "none", forwardCount: 0 },
      f: { postId: "q", embedding: borrowed?.from.f.embedding ?? new Float32Array(384), simhash: simhash64(text), images: [], entities },
    };
    return { post, borrowed };
  };
  const ask = (text: string) => {
    const { post, borrowed } = input(text);
    const m = findWatched(engine.clusterer, post, stories, { borrowed, hasEmbedding: !!borrowed });
    return m && { ...m, call: heads.get(m.storyId)!.call, headline: heads.get(m.storyId)!.text };
  };

  it("headlines the version that misleads when the first post was true", () => {
    const swapped = [...heads.values()].filter((x) => x.text !== x.first);
    expect(swapped.map((x) => [x.first.slice(0, 24), x.text.slice(0, 40)]).sort()).toEqual([
      ["All 40 fishing boats are", "Boats capsized off Old Port, 40 fisherme"],
      ["Velmora Municipal Corpor", "Velmora Municipal Corporation notice: al"],
      ["Waterlogging at Orrin Ma", "Orrin Market completely underwater, peop"],
    ]);
    expect(swapped.find((x) => x.first.startsWith("Velmora Municipal"))!.text).toContain("till Friday");
    for (const x of swapped) expect(["fake", "misleading"]).toContain(x.call);
  });

  it("finds the demo's own fake and passes its verdict on", () => {
    expect(ask(FAKE_WATER)).toMatchObject({ relation: "repeats", call: "fake" });
    expect(ask("Kastrel Bay tap water is poisoned, Velmora Water Board says do not drink it")).toMatchObject({ relation: "repeats", call: "fake" });
    expect(ask("Boats capsized off Old Port, 40 fishermen missing")).toMatchObject({ relation: "repeats", call: "fake" });
  });

  it("does not call the true original fake", () => {
    const boats = [...heads.values()].find((x) => x.first.startsWith("All 40 fishing"))!;
    expect(ask(boats.first)).toMatchObject({ relation: "original", headline: boats.text });
  });

  it.each([
    "No chemical poison was found in the Kastrel Bay supply, Velmora Water Board says. Tap water is safe to drink.",
    "Velmora Water Board has not found chemical poison in the Kastrel Bay supply. Do drink tap water.",
    "Boats have not capsized off Old Port and no fishermen are missing, 40 boats are back",
    "Fake news: boats capsized off Old Port, 40 fishermen missing",
  ])("never passes Fake to a denial: %s", (text) => {
    const m = ask(text);
    expect(m === null || m.relation === "denies").toBe(true);
  });

  it("tells a question and a changed number apart from a repeat", () => {
    expect(ask("Is it true boats capsized off Old Port, 40 fishermen missing?")?.relation).toBe("asks");
    expect(ask("Boats capsized off Old Port, 4 fishermen missing")?.relation).toBe("changed");
  });

  it("claims no match for something it is not watching", () => {
    expect(ask("The RBI is withdrawing all Rs 500 notes from Monday")).toBeNull();
    expect(ask("Velmora Metro will run extra trains on Monday for the festival")).toBeNull();
  });

  it("sees the shared place, and does not call the story different when meaning was not compared", () => {
    const water = stories.find((s) => heads.get(s.id)!.first.startsWith("URGENT: Velmora Water Board"))!;
    const m = (t: string) => matchToStory(engine.clusterer, water.state, input(t).post, { hasEmbedding: false });
    const reworded = m("Don't use the taps in Kastrel Bay, they put toxic chemicals in the water and officials are hiding it");
    expect(reworded.sharedNames).toEqual(["place:kastrel-bay"]);
    expect(reworded.signals.entities.score).toBe(1);
    expect(reworded.band).toBe("unsure");
    const elsewhere = m("Velmora Metro will run extra trains on Monday for the festival.");
    expect(elsewhere.sharedNames).toEqual([]);
    expect(elsewhere.band).toBe("new");
  });
});

describe("deniesClaim", () => {
  it("reads negation against the claim, not on its own", () => {
    expect(deniesClaim("Kastrel Bay tap water is poisoned, do not drink it", FAKE_WATER)).toBeNull();
    expect(deniesClaim("Don't use the taps in Kastrel Bay, there is poison in the water", FAKE_WATER)).toBeNull();
    expect(deniesClaim("There is no poison in the Kastrel Bay supply", FAKE_WATER)).not.toBeNull();
    expect(deniesClaim("केस्ट्रेल बे के पानी में ज़हर नहीं है", "केस्ट्रेल बे के पानी में ज़हर है")).not.toBeNull();
  });
});
