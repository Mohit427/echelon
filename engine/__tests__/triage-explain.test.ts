import { describe, expect, it } from "vitest";
import { explain } from "../explain/templates";
import { harmOf, triage } from "../triage/score";
import type { Evidence, Verdict } from "../contracts";

const ev = (signal: string, direction: Evidence["direction"], strength: number, status: Evidence["status"] = "ok"): Evidence =>
  ({ id: `x:${signal}`, agent: "claim_check", signal, value: 0, direction, strength, status, reason: `${signal} reason`, postIds: ["p1"], artifacts: {} }) as Evidence;
const verdict = (label: Verdict["label"], probability: number, abstained = false) => ({ label, probability, abstained, topEvidenceIds: [], explanationEn: "", explanationHi: "", modelVersion: "t" }) as Verdict;

describe("template explanations", () => {
  it("leads with the strongest evidence for the call, says what it could not check and what would change it", () => {
    const e = explain(verdict("false_claim", 0.88), [ev("contradiction", "supports_false", 0.8), ev("coordination_score", "supports_false", 0.6), ev("patient_zero", "supports_true", 0.5), ev("face_swap", "neutral", 0, "not_checked")], [], [{ from: 0.8, to: 1, n: 20, observed: 0.9 }]);
    expect(e.call).toBe("fake");
    expect(e.headline).toMatch(/^Likely fake: an official account denies it/);
    expect(e.top.map((t) => t.id)).toEqual(["x:contradiction", "x:coordination_score"]);
    expect(e.top[0].picture).toBe("official_post");
    expect(e.confidence.meaning).toBe("On our validation feed, 9 in 10 posts at this level were fake or misleading.");
    expect(e.notChecked).toEqual(["face_swap reason"]);
    expect(e.wouldChange[0]).toMatch(/official account/);
  });
  it("says plainly when nothing was found", () => {
    const e = explain(verdict("unverified", 0.65, true), []);
    expect(e.call).toBe("needs_human");
    expect(e.headline).toBe("Needs a human: none of the checks found anything either way.");
    expect(e.confidence.meaning).toBeNull();
  });
});

describe("triage", () => {
  it("reads harm from topic and urgency", () => {
    expect(harmOf(["URGENT: poison in the tap water! Share now"]).cls).toBe("health");
    expect(harmOf(["Lovely fair tonight"]).cls).toBe("other");
  });
  it("collapses a story into one item, keeps looks-real out, and never moves low confidence into the flagged lane", () => {
    const now = 100 * 60_000;
    const posts = (n: number, followers: number) => Array.from({ length: n }, (_, i) => ({ t: now - i * 60_000, followers, forwards: 3 }));
    const q = triage(
      [
        { storyId: "A", call: "fake", probability: 0.9, texts: ["Poison in the water, share now!"], posts: posts(30, 5000) },
        { storyId: "B", call: "needs_human", probability: 0.6, texts: ["Hospital oxygen running out"], posts: posts(40, 50000) },
        { storyId: "C", call: "looks_real", probability: 0.1, texts: ["Fair tonight"], posts: posts(10, 100) },
        { storyId: "D", call: "fake", probability: 0.8, texts: ["Market closed"], posts: posts(3, 50), variantOf: "A" },
      ],
      now,
    );
    expect(q.map((x) => x.storyId)).toEqual(["A", "B", "D"]);
    expect(q.find((x) => x.storyId === "B")!.lane).toBe("needs_human");
    expect(q[0].posts).toBe(30);
    expect(q[0].why).toMatch(/health harm/);
  });
});

import { carriesFlag, spreadsText } from "../explain/attribution";
describe("which posts carry a story's flag", () => {
  it("never flags people questioning the claim, or the genuine original", () => {
    expect(spreadsText("Power cut for 5 days in Brisk Hill, share!")).toBe(true);
    expect(spreadsText("Wasn't Eastline Power saying 6 pm today? This screenshot says 5 days.")).toBe(false);
    expect(spreadsText("Is Marrowick Tramways really closing for a month?")).toBe(false);
    expect(carriesFlag({ id: "orig", text: "Power returns by 6 pm today." }, new Set(["orig"]))).toBe(false);
  });
});
