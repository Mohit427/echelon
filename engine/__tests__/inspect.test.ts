import { describe, expect, it } from "vitest";
import { readReport } from "../../lib/inspect/verdict";
import { wordingCues } from "../../lib/inspect/cues";
import type { InspectReport } from "../../lib/inspect/client";

const base = (p: Partial<InspectReport>): InspectReport => ({ id: "I", startedAt: 0, input: { text: "", fileName: null, fileType: null, preview: null, duration: null }, pending: [], errors: [], ...p });
const ok = (score: number) => ({ status: "ok" as const, score, note: null });
const off = (note: string) => ({ status: "not_checked" as const, score: null, note });

describe("upload report verdict", () => {
  it("calls an image AI-generated at the likely line, and names the generator", () => {
    const r = readReport(base({ image: { kind: "image", aiGenerated: ok(0.97), deepfake: ok(0.02), generators: [{ name: "midjourney", score: 0.9 }], provider: "sightengine" } }));
    expect(r.call).toBe("ai_generated");
    expect(r.findings[0].reading).toMatch(/most like midjourney \(97%\)/);
  });
  it("says possibly between the two lines, and no signs below them, never proof of genuine", () => {
    expect(readReport(base({ image: { kind: "image", aiGenerated: ok(0.6), deepfake: ok(0.1), generators: [], provider: "sightengine" } })).call).toBe("possibly_ai");
    const clean = readReport(base({ image: { kind: "image", aiGenerated: ok(0.03), deepfake: ok(0.1), generators: [], provider: "sightengine" } }));
    expect(clean.call).toBe("no_signs");
    expect(clean.line).toMatch(/not proof/);
  });
  it("an AI marker in the file decides it even when the detector is down", () => {
    const r = readReport(base({ metadata: { aiMarker: "The file labels itself as made by an AI model", contentCredentials: true, camera: null, software: null, taken: null, stripped: false }, image: { kind: "image", aiGenerated: off("no key"), deepfake: off("no key"), generators: [], provider: null } }));
    expect(r.call).toBe("ai_generated");
    expect(r.notChecked.map((n) => n.check)).toContain("AI-generated image");
  });
  it("flags a face-swapped video and a cloned voice from their scores", () => {
    const frames = [0.9, 0.8, 0.1].map((d, t) => ({ t, deepfake: d, aiGenerated: 0.1 }));
    const r = readReport(base({ video: { kind: "video", frames, aiGenerated: ok(0.1), deepfake: ok(0.85), voiceClone: { ...ok(0.9), segments: [] }, mode: "keyframes", provider: "sightengine" } }));
    expect(r.call).toBe("deepfake");
    expect(r.findings.find((f) => f.id === "vdf")!.reading).toMatch(/2 of 3 frames/);
    expect(r.findings.some((f) => f.id === "voice" && f.severity === "fake")).toBe(true);
  });
  it("a false claim makes the call; unverified claims do not", () => {
    const text = (verdict: "false" | "unverified" | "true") => ({ kind: "text" as const, status: "ok" as const, note: null, lang: "en", claims: [{ claim: "X", verdict, confidence: 0.9, why: "Because.", sourceIds: [] }], summary: null, cues: [], sources: [], factChecks: [], provider: "gemini" as const });
    expect(readReport(base({ text: text("false") })).call).toBe("false_claim");
    expect(readReport(base({ text: text("true") })).call).toBe("claims_hold");
    expect(readReport(base({ text: text("unverified") })).call).toBe("unverified");
  });
  it("does not clear an unproven claim because the image looks untouched", () => {
    const image = { kind: "image" as const, aiGenerated: ok(0.03), deepfake: ok(0.1), generators: [], provider: "sightengine" as const };
    const text = { kind: "text" as const, status: "ok" as const, note: null, lang: "en", claims: [{ claim: "X", verdict: "unverified" as const, confidence: 0.4, why: "", sourceIds: [] }], summary: null, cues: [], sources: [], factChecks: [], provider: "gemini" as const };
    expect(readReport(base({ image, text })).call).toBe("unverified");
  });
  it("reads a fact-check rating by its meaning, so 'Not false' is not flagged", () => {
    const text = (rating: string) => ({ kind: "text" as const, status: "ok" as const, note: null, lang: "en", claims: [], summary: null, cues: [], sources: [], factChecks: [{ claim: "X", publisher: "P", rating, url: "u" }], provider: "gemini" as const });
    expect(readReport(base({ text: text("False") })).call).toBe("false_claim");
    expect(readReport(base({ text: text("Not false") })).call).not.toBe("false_claim");
  });
  it("with every check down, says nothing could be checked and why", () => {
    const r = readReport(base({ text: { kind: "text", status: "not_checked", note: "no Gemini key", lang: null, claims: [], summary: null, cues: [], sources: [], factChecks: [], provider: null } }));
    expect(r.call).toBe("not_checked");
    expect(r.line).toBe("no Gemini key");
  });
});

describe("wording cues", () => {
  it("finds forward-to-all and urgency, and stays quiet on plain news", () => {
    expect(wordingCues("URGENT!! Forward this to everyone now")).toEqual(expect.arrayContaining(["Asks you to forward it to everyone", "Urgent, alarm wording", "Heavy punctuation"]));
    expect(wordingCues("The council said the road reopens on Monday, according to its website.")).toEqual([]);
  });
});
