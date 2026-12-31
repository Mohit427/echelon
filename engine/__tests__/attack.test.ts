import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { attackPosts, originalOf, runAttack, type AttackBase, type AttackPlan, type Spreader } from "../attack/run";
import { LIES, photoFor } from "../attack/lies";
import { callOf } from "../contracts/call";
import { borrowMeaning } from "../hooks";
import { buildJourney } from "../lineage/journey";
import { buildLineage } from "../lineage/tree";
import { verifyStory } from "../router/router";
import { simhash64 } from "../fingerprint";
import { fromHex64 } from "../fingerprint/hamming";
import { EntityLinker } from "../narratives/entities";
import { EchelonEngine } from "../runtime/engine";

const read = (f: string) => fs.readFileSync(path.resolve(import.meta.dirname, "../../public/data", f));
const json = (f: string) => JSON.parse(read(f).toString());

function setup() {
  const seed = json("seed.json");
  const engine = new EchelonEngine(seed, json("features.json"), new Int8Array(new Uint8Array(read("embeddings.bin")).buffer));
  engine.runAll();
  const gaz = json("gazetteer.json");
  const linker = new EntityLinker(gaz);
  const nameWords = new Set<string>(gaz.filter((g: { kind: string }) => g.kind !== "topic").flatMap((g: { forms: string[] }) => g.forms.flatMap((f) => f.toLowerCase().split(/\s+/))));
  const all = engine.enginePostsOf(engine.posts.map((p) => p.id)).sort((a, b) => a.t - b.t);
  const base: Omit<AttackBase, "picture"> = {
    accounts: engine.accounts,
    simStart: Date.parse(seed.simStart),
    archive: json("hash-index.json"),
    factChecks: json("factchecks.json").records,
    start: Date.parse(seed.simEnd) + 60_000,
    officials: all.filter((p) => engine.accounts.get(p.post.authorId)?.verified),
    pictured: all.filter((p) => p.f.images.length),
    link: (t) => linker.link(t),
    meaning: (t) => borrowMeaning({ text: t, simhash: simhash64(t), entities: linker.link(t) }, all, { nameWords })?.from.f.embedding ?? null,
    dim: 384,
  };
  // The same file the page uses for an old photo; a stamped copy from the feed stands in for the one the page stamps itself.
  const pictureAt = (src: string) => {
    const p = all.find((x) => x.post.media[0]?.src === src);
    if (p) return { media: p.post.media[0], feature: p.f.images[0] };
    const a = base.archive.find((x) => x.src === src)!;
    return {
      media: { id: a.id, type: "image" as const, src, sha256: a.sha256 },
      feature: { mediaId: a.id, sha256: a.sha256, phash: fromHex64(a.phash), dhash: fromHex64(a.dhash), variants: a.variants.map(fromHex64), aspect: 4 / 3 },
    };
  };
  return { base, engine, pictureAt };
}
const { base, engine, pictureAt } = setup();
const plan = (lie: string, who: Spreader, more: Partial<AttackPlan> = {}): AttackPlan => ({ lie, who, pushes: 0, urgent: false, hindi: null, ...more });
const NEW_LIE = "A tiger escaped from the zoo near Ashvali. Lock your doors!";

describe("attack the city", () => {
  it("answers every combination, and never says caught without a proof", async () => {
    const lines: string[] = [];
    for (const lie of [...LIES.map((l) => l.text), NEW_LIE])
      for (const who of ["one", "swarm", "official"] as const)
        for (const pic of ["none", "old", "edited"] as const) {
          const picture = pic === "none" ? null : pictureAt(pic === "old" ? photoFor(lie, "old") : "/media/seed/flood-crop-overlay.jpg");
          const r = await runAttack(plan(lie, who), { ...base, picture });
          expect(r.findings).toHaveLength(5);
          if (r.call === "fake" || r.call === "misleading") expect(r.findings.some((f) => f.kind === "proof")).toBe(true);
          if (pic === "none") expect(r.findings.slice(0, 2).map((f) => f.kind)).toEqual(["none", "none"]);
          lines.push(`${lie.slice(0, 22)} | ${who} | ${pic} => ${r.call}/${r.label} ${r.probability} @${r.minutes}m ${r.seen} posts :: ${r.findings.map((f) => `${f.kind}: ${f.answer}`).join(" / ")}`);
        }
    if (process.env.ATTACK_TABLE) fs.writeFileSync(process.env.ATTACK_TABLE, lines.join("\n"));
  }, 60_000);

  it("catches fake accounts and an old photo, and leaves one person's bare claim to a human", async () => {
    expect((await runAttack(plan(NEW_LIE, "swarm"), { ...base, picture: null })).label).toBe("coordinated_campaign");
    const old = await runAttack(plan(NEW_LIE, "one"), { ...base, picture: pictureAt(photoFor(NEW_LIE, "old")) });
    expect(old.call).toBe("misleading");
    expect(old.findings[1].kind).toBe("proof");
    expect((await runAttack(plan(NEW_LIE, "one"), { ...base, picture: null })).call).toBe("needs_human");
  });

  it("shows its own miss: a hacked official account with no picture fools it", async () => {
    const r = await runAttack(plan(NEW_LIE, "official"), { ...base, picture: null });
    expect(r.call).toBe("looks_real");
    expect(r.findings[3].kind).toBe("trusted");
  });

  it("never lets a hacked official account's stamped photo pass: a person decides, also when a few ordinary people post it at once", async () => {
    const picture = pictureAt("/media/seed/flood-crop-overlay.jpg");
    for (const lie of [NEW_LIE, LIES[0].text])
      for (const more of [{}, { pushes: 3, urgent: true }]) {
        const r = await runAttack(plan(lie, "official", more), { ...base, picture });
        // Ordinary accounts posting in step are not proof of a campaign (a crowd does the same), so they settle nothing.
        expect(r.call).toBe("needs_human");
        expect(r.findings[0].kind).toBe("proof");
        expect(r.findings[3].kind).not.toBe("trusted");
      }
  });

  it("never flags a verified account's genuine post: words alone, its own photo, a crop, or one somebody else edits later", async () => {
    const verified = [...engine.accounts.values()].filter((a) => a.verified);
    expect(verified.length).toBeGreaterThan(3);
    const flood = pictureAt("/media/seed/flood.jpg");
    const cropped = pictureAt("/media/seed/flood-crop.jpg");
    const stamped = pictureAt("/media/seed/flood-crop-overlay.jpg");
    const table: string[] = [];
    for (const who of verified)
      for (const [kind, picture] of [["words", null], ["photo", flood], ["crop", cropped], ["edited later", cropped], ["stamped itself", stamped]] as const) {
        const { posts, accounts } = attackPosts(plan("Ferries at the Old Port run every ten minutes today.", "official"), { ...base, picture });
        posts[0] = { ...posts[0], post: { ...posts[0].post, authorId: who.id, platform: who.platform } };
        // Somebody passing it on stamps their own words over the photo.
        if (kind === "edited later") posts[2] = { ...posts[2], post: { ...posts[2].post, media: [stamped.media] }, f: { ...posts[2].f, images: [stamped.feature] } };
        const original = kind === "crop" ? base.pictured.find((p) => p.post.media[0].src === "/media/seed/flood.jpg")! : kind === "stamped itself" ? originalOf(picture!.feature, base.pictured) : null;
        const pair = original ? [original, posts[0]] : kind === "edited later" ? [posts[0], posts[2]] : [posts[0]];
        const journey = buildJourney(buildLineage(pair) ?? { rootId: pair[0].post.id, edges: [] }, pair.map((p) => p.post));
        const { verdict, evidence } = await verifyStory({ ...base, accounts, storyId: "genuine", posts, journey, officials: () => [] });
        const edit = evidence.find((e) => e.signal === "image_edit_lineage")?.strength ?? 0;
        table.push(`${who.handle} | ${kind} | edit ${edit} => ${verdict.label} ${verdict.probability}`);
        const call = callOf(verdict.label, verdict.abstained);
        expect(call, table.at(-1)).toBe(kind === "stamped itself" ? "needs_human" : "looks_real");
        if (kind === "crop") expect(edit).toBe(0.6);
        if (kind === "edited later" || kind === "stamped itself") expect(edit).toBe(0.85);
      }
    if (process.env.GENUINE_TABLE) fs.writeFileSync(process.env.GENUINE_TABLE, table.join("\n"));
  });

  it("does not call a few ordinary people posting together a campaign, and does not say they look independent", async () => {
    const r = await runAttack(plan(NEW_LIE, "one", { pushes: 3, urgent: true }), { ...base, picture: null });
    expect(r.call).toBe("needs_human");
    expect(r.findings[4]).toMatchObject({ kind: "clear", answer: expect.stringMatching(/^Not clear/) });
    const swarm = await runAttack(plan(NEW_LIE, "swarm"), { ...base, picture: null });
    expect(swarm.findings[4].answer).toMatch(/accounts created together.*[^…]$/);
  });

  it("gives the same answer to the same attack", async () => {
    const go = () => runAttack(plan(NEW_LIE, "one", { pushes: 3, urgent: true }), { ...base, picture: null });
    expect(await go()).toEqual(await go());
  });

  it("adds nothing to the watched feed", async () => {
    const before = [engine.accounts.size, engine.posts.length];
    await runAttack(plan(NEW_LIE, "swarm"), { ...base, picture: null });
    expect([engine.accounts.size, engine.posts.length]).toEqual(before);
  });
});
