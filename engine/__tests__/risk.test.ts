import { describe, expect, it } from "vitest";
import type { Post } from "../contracts";
import { groupMakesClaim, riskyClaim } from "../claims/risk";
import { originalPosts } from "../explain/attribution";
import type { Journey } from "../lineage/journey";
import { labelEdge } from "../lineage/edgeLabel";
import type { EnginePost, ImageFeature } from "../narratives/features";
import { emptyEngine, feedSink, finalChecks, officialsOf, reachOf } from "../watch/watcher";
import type { FeedItem } from "../feed/schema";

describe("a claim that matters", () => {
  it("is told from its words, in English and Hindi", () => {
    for (const t of ["Two workers died in the blast at the mill", "पुल गिर सकता है, उधर मत जाओ", "Your bank account will be blocked, click the link", "Schools closed tomorrow by order of the court"]) expect(riskyClaim(t), t).toBe(true);
  });
  it("is not chatter, a warning, a denial or a question", () => {
    for (const t of ["Good morning, chai time", "What a goal, we are through to the final!", "Beware, this refund link is a scam, never share your OTP", "Reports of a bridge collapse are false", "Is it true that the bridge collapsed?", "सुप्रभात दोस्तों"]) expect(riskyClaim(t), t).toBe(false);
  });
  it("needs half the group", () => {
    expect(groupMakesClaim(["पुल में दरार", "पुल गिर सकता है", "क्या हुआ"])).toBe(true);
    expect(groupMakesClaim(["lovely sunset", "so pretty", "road closed lol"])).toBe(false);
  });
});

const item = (id: string, min: number, text: string, verified = false): FeedItem => ({ id, platform: "chirp", type: "text", author: { handle: verified ? "office" : `u${id}`, createdAt: "2019-01-01T00:00:00Z", followers: 10, verified }, text, media: [], t: new Date(Date.parse("2027-01-01T04:00:00Z") + min * 60_000).toISOString(), forwardCount: 0, replyTo: null, lang: null, extra: {} }) as FeedItem;
/** Every post in its own direction, so nothing joins and each stands alone. */
const setup = () => {
  const engine = emptyEngine();
  let at = -1;
  const seen: string[] = [];
  const tools = { dim: 384, embed: async () => (at++, Float32Array.from({ length: 384 }, (_, i) => Number(i === at))), link: () => [] as string[] };
  const ctx = { archive: [], factChecks: [], simStart: 0, officials: officialsOf(engine) };
  const onCheck = (id: string, _t: number, r: { verdict: { label: string } }) => void seen.push(`${id}:${r.verdict.label}`);
  return { engine, ctx, seen, onCheck, sink: feedSink(engine, tools, ctx, { minStory: 3, onCheck }) };
};

describe("a post nobody has repeated yet", () => {
  it("is flagged at once when it is built like a scam; the rest is counted, not queued", async () => {
    const s = setup();
    await s.sink([item("a", 0, "Dear customer, your account will be blocked. Update KYC now on this link"), item("b", 1, "Good morning everyone"), item("c", 2, "Heard a loud blast near the old mill")], 0);
    expect(s.seen).toEqual(["N-001:false_claim"]);
    expect(reachOf(s.engine, 3)).toEqual({ inStory: 1, alone: 1, notChecked: 1 });
    expect(await finalChecks(s.engine, s.ctx, 3, 0, s.onCheck)).toEqual(["N-001"]);
  });
  it("is not looked at early when an official account wrote it", async () => {
    const s = setup();
    await s.sink([item("v", 0, "Update your KYC at the branch or your account will be blocked", true)], 0);
    expect(s.seen).toEqual([]);
  });
});

it("a clip of an untouched photo is a re-share, not a stamped copy", () => {
  const img = (h: bigint, variants = [h]): ImageFeature => ({ mediaId: "", sha256: String(h), phash: h, dhash: h, variants, aspect: 1.33 });
  const m = (id: string, type: "image" | "video", f: ImageFeature) => ({ post: { id, text: "Boats at the harbour", lang: "en", media: [{ type }] } as unknown as Post, t: 0, f: { postId: id, embedding: new Float32Array(1), simhash: 0n, images: [f], entities: [] } }) as EnginePost;
  const photo = m("o", "image", img(0n, [0n, 0x3f0n]));
  expect(labelEdge(photo, m("clip", "video", img(0xffn, [0xffn, 0x3fn])))).toEqual(["reencode"]);
  // One crop matches, but the whole frame is too far off for a zoom.
  expect(labelEdge(photo, m("banner", "video", img(0x3fffffn, [0x3fffffn, 0x3f0n])))).toEqual(["overlay"]);
  expect(labelEdge(photo, m("stamped still", "image", img(0x3ffn)))).toEqual(["overlay"]);
  expect(labelEdge(photo, m("stamped clip", "video", img(0xffffff000n)))).toEqual(["overlay"]);
});

it("a flag about an edited picture stays off posts that show the untouched one", () => {
  const step = (id: string, parent: string | null, labels: string[]) => ({ id, firstPostId: id, parent, postIds: [id], via: parent ? { kind: "change", labels } : { kind: "origin" } });
  const journey = { steps: [step("o", null, []), step("stamped", "o", ["overlay"]), step("said again", "stamped", ["recaption"]), step("clip", "o", ["recaption"]), step("words only", "o", ["recaption"])] } as unknown as Journey;
  const ev = [{ id: "x", agent: "media_forensics", signal: "image_edit_lineage", value: 1, direction: "supports_false", strength: 0.85, status: "ok", reason: "", postIds: ["stamped"], artifacts: {} }] as never;
  expect([...originalPosts(ev, journey, new Set(["o", "stamped", "said again", "clip"]))]).toEqual(["o", "clip"]);
});
