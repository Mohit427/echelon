import { beforeAll, describe, expect, it } from "vitest";
import { simhash64 } from "../fingerprint";
import { borrowMeaning, type BorrowedMeaning } from "../hooks/borrow";
import { EntityLinker } from "../narratives/entities";
import type { EnginePost } from "../narratives/features";
import { EchelonEngine } from "../runtime/engine";
import { GAZETTEER } from "../../simulator/world";
import { loadSeedData } from "../../scripts/lib/load";

// Offline meaning: an upload borrows a known post's meaning only when it is clearly the same claim.
describe("borrowMeaning", () => {
  let all: EnginePost[];
  let borrow: (t: string) => BorrowedMeaning | null;
  beforeAll(() => {
    const { seed, features, embeddings } = loadSeedData();
    const engine = new EchelonEngine(seed, features, embeddings);
    all = engine.enginePostsOf(engine.posts.map((p) => p.id));
    const linker = new EntityLinker(GAZETTEER);
    const nameWords = new Set(GAZETTEER.filter((g) => g.kind !== "topic").flatMap((g) => g.forms.flatMap((f) => f.toLowerCase().split(/\s+/))));
    borrow = (t) => borrowMeaning({ text: t, simhash: simhash64(t), entities: linker.link(t) }, all, { nameWords });
  });

  it("borrows for exact copies, ignoring case, punctuation and emoji", () => {
    const p = all.find((x) => x.post.text.startsWith("URGENT: Velmora Water Board"))!;
    expect(borrow(p.post.text.toLowerCase().replace(/[!⚠️.]/gu, ""))?.kind).toBe("exact");
  });

  it.each([
    ["near-copy with a date added", "Velmora Water Board has found chemical poison in the Kastrel Bay supply on Friday 14 March. Do NOT drink tap water. Share with family!", /Water Board/],
    ["reworded", "URGENT: Velmora Water Board found chemical poison in Kastrel Bay supply. Don't drink tap water today!! Share with all groups", /Water Board/],
    ["paraphrased", "Kastrel Bay tap water is poisoned, Velmora Water Board says do not drink it", /Water Board/],
    ["the headline alone", "Boats capsized off Old Port, 40 fishermen missing", /Boats capsized/],
    ["a summary in other words", "Tidewell Pharma fever tablets from the Ashvali health camp are expired, do not give them to children", /Tidewell/],
  ])("links a %s", (_, text, from) => {
    const b = borrow(text);
    expect(b).not.toBeNull();
    expect(b!.from.post.text).toMatch(from);
  });

  it.each([
    ["the opposite claim", "Velmora Water Board says the Kastrel Bay supply is safe after routine testing."],
    ["a different claim about the same place", "Velmora Metro will run extra trains on Monday for the festival"],
    ["another different claim", "Old Port fish market closed today for cleaning"],
    ["no names at all", "Do not drink the tap water today, share with family"],
  ])("does not link %s", (_, text) => {
    expect(borrow(text)).toBeNull();
  });
});
