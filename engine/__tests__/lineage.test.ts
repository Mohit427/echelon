import { describe, expect, it } from "vitest";
import { lineageMetrics } from "../eval/lineageMetrics";
import { buildLineage, labelEdge } from "../lineage";
import { EchelonEngine } from "../runtime/engine";
import { loadSeedData } from "../../scripts/lib/load";
import { ep } from "./helpers";

describe("labelEdge", () => {
  it("labels a translation", () => {
    const en = ep({ text: "Schools closed on Monday in Velmora", axis: 0 });
    const hi = ep({ text: "वेलमोरा में सोमवार को स्कूल बंद", axis: 0, lang: "hi" });
    expect(labelEdge(en, hi)).toContain("translation");
  });
  it("labels a date edit and not a recaption when only the date moved", () => {
    const a = ep({ text: "All schools in Velmora will remain closed on Monday due to the rain alert", axis: 0 });
    const b = ep({ text: "All schools in Velmora will remain closed till Friday due to the rain alert", axis: 0 });
    expect(labelEdge(a, b)).toEqual(["date_edit"]);
  });
  it("labels a recaption when the words change", () => {
    const a = ep({ text: "Waterlogging at Orrin Market after the morning rain, drive carefully", axis: 0 });
    const b = ep({ text: "Orrin Market completely underwater, people trapped inside shops", axis: 0 });
    expect(labelEdge(a, b)).toContain("recaption");
  });
  it("labels crop, overlay and re-encode from image relations", () => {
    const base = { sha256: "a".repeat(64), phash: 0n, variants: [0n, 0b11n], aspect: 1.333 };
    const parent = ep({ text: "same", axis: 0, images: [base] });
    const crop = ep({ text: "same", axis: 0, images: [{ sha256: "b".repeat(64), phash: 0b11n, aspect: 1.0 }] });
    const overlay = ep({ text: "same", axis: 0, images: [{ sha256: "c".repeat(64), phash: 0xffn, aspect: 1.333 }] });
    const reenc = ep({ text: "same", axis: 0, images: [{ sha256: "d".repeat(64), phash: 0b1n, aspect: 1.333 }] });
    expect(labelEdge(parent, crop)).toEqual(["crop"]);
    expect(labelEdge(parent, overlay)).toEqual(["overlay"]);
    expect(labelEdge(parent, reenc)).toEqual(["reencode"]);
    expect(labelEdge(parent, ep({ text: "same", axis: 0, images: [base] }))).toEqual(["copy"]);
  });
  it("labels a photo dropped again without words as a copy, not a translation or a new caption", () => {
    // Bug: a seed photo re-dropped with no caption read as "Translated" (an empty post counts as English) or "Re-captioned".
    const base = { sha256: "a".repeat(64), phash: 0n, variants: [0n], aspect: 1.333 };
    const hindi = ep({ text: "ओल्ड पोर्ट के पास नावें पलटीं, 40 मछुआरे लापता", lang: "hi", axis: 0, images: [base] });
    const english = ep({ text: "Boats capsized off Old Port, 40 fishermen missing", axis: 0, images: [base] });
    const bare = () => ep({ text: "", lang: "en", axis: 0, images: [base] });
    expect(labelEdge(hindi, bare())).toEqual(["copy"]);
    expect(labelEdge(english, bare())).toEqual(["copy"]);
    // The other way round the words are new: a bare photo given a caption is re-captioned.
    expect(labelEdge(bare(), english)).toEqual(["recaption"]);
  });
});

describe("buildLineage", () => {
  it("roots at the earliest post, prefers explicit parents, and points every edge back in time", () => {
    const root = ep({ id: "r", text: "original notice about the bridge", axis: 0, minute: 0 });
    const a = ep({ id: "a", text: "original notice about the bridge", axis: 0, minute: 5 });
    const b = ep({ id: "b", text: "totally unrelated phrasing here", axis: 3, minute: 9, parentId: "r" });
    const c = ep({ id: "c", text: "original notice about the bridge!!", axis: 0, minute: 12 });
    const l = buildLineage([c, b, a, root])!;
    expect(l.rootId).toBe("r");
    expect(l.edges).toHaveLength(3);
    const byChild = Object.fromEntries(l.edges.map((e) => [e.childId, e]));
    expect(byChild.b.parentId).toBe("r");
    expect(byChild.b.explicit).toBe(true);
    const time = { r: 0, a: 5, b: 9, c: 12 } as Record<string, number>;
    for (const e of l.edges) expect(time[e.parentId]).toBeLessThan(time[e.childId]);
  });
});

describe("seed mutation chains (integration, ground truth)", () => {
  const { seed, features, embeddings, truth } = loadSeedData();
  const engine = new EchelonEngine(seed, features, embeddings);
  engine.runAll();
  const asg = engine.assignments();
  const results = ["S-M1", "S-M2", "S-M3"].map((story) => {
    const counts = new Map<string, number>();
    for (const p of truth.stories.find((s) => s.id === story)!.postIds)
      counts.set(asg.get(p)!, (counts.get(asg.get(p)!) ?? 0) + 1);
    const nid = [...counts].sort((x, y) => y[1] - x[1])[0][0];
    return { story, m: lineageMetrics(engine.lineage(nid)!, story, truth) };
  });

  it("finds patient zero for every mutation chain", () => {
    for (const r of results) expect(r.m.rootCorrect, r.story).toBe(true);
  });

  it("attaches posts to the right mutation stage", () => {
    for (const r of results) expect(r.m.parentStageAccuracy, r.story).toBeGreaterThanOrEqual(0.95);
  });

  it("labels most planted mutations (excluding indistinguishable re-encodes)", () => {
    const muts = results.flatMap((r) => r.m.mutations).filter((x) => !x.truth.includes("reencode"));
    const hit = muts.filter((x) => x.truth.every((l) => x.got.includes(l))).length;
    expect(hit / muts.length).toBeGreaterThanOrEqual(0.7);
  });
});
