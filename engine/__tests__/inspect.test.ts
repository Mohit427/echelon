import { describe, expect, it } from "vitest";
import { readReport } from "../../lib/inspect/verdict";
import { rateChecks, readAnswer } from "../../lib/server/matchClaims";
import { baitIn, bestPassages, checkedReadings, missingNumbers, pairs, readArticle, tooNewToRefute } from "../../lib/server/trusted";
import { wordingCues } from "../../lib/inspect/cues";
import type { InspectReport } from "../../lib/inspect/client";
import { cleanWords } from "../../lib/inspect/ocr";
import { lookUp, passages } from "../../lib/inspect/watched";
import { chanceMisleads } from "../../lib/verdict";
import type { WatchedAnswer } from "../../workers/protocol";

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

const FAKE = "Velmora Water Board has found chemical poison in the Kastrel Bay supply";
const answer = (relation: "repeats" | "changed" | "original" | "denies" | "asks" | "similar" | null, label: "coordinated_campaign" | "likely_authentic" | "missing_context" = "coordinated_campaign"): WatchedAnswer => ({
  compared: 17,
  meaning: "borrowed",
  near: [],
  match: relation && { storyId: "N-045", claim: FAKE, claimLang: "en", verdict: { label, probability: 0.99, abstained: false }, relation, cue: null, matchedText: FAKE, origin: null },
});
const noWeb = { kind: "text" as const, status: "not_checked" as const, note: "The wider web search was not available just now, so news sites were not checked.", lang: null, claims: [], summary: null, cues: [], sources: [], factChecks: [], provider: null, factCheckSearched: true };
const cleanImage = { kind: "image" as const, aiGenerated: ok(0.03), deepfake: ok(0.1), generators: [], provider: "sightengine" as const };
const picture = { text: "", fileName: "a.png", fileType: "image" as const, preview: null, duration: null };

describe("pasted text against the watched stories", () => {
  it("gives the watched story's verdict when the text repeats it, with web search down", () => {
    const r = readReport(base({ text: noWeb, watched: { text: answer("repeats") } }));
    expect(r).toMatchObject({ call: "known_story", severity: "fake", headline: "This is fake" });
    expect(r.story?.match.storyId).toBe("N-045");
    expect(r.line).toContain(FAKE);
    expect(readReport(base({ text: noWeb, watched: { text: answer("repeats", "missing_context") } })).headline).toBe("This is misleading");
  });
  it.each(["changed", "original", "denies", "asks", "similar"] as const)("does not call it fake when the relation is %s", (relation) => {
    const r = readReport(base({ text: noWeb, watched: { text: answer(relation) } }));
    expect(r.call).toBe("known_story");
    expect(r.severity).not.toBe("fake");
    expect(r.headline).not.toMatch(/\bfake\b/i);
  });
  it("with no match and no web search, says what was searched and that it is unproven, with no talk of keys", () => {
    const r = readReport(base({ text: noWeb, watched: { text: answer(null) } }));
    expect(r.call).toBe("unverified");
    expect(r.line).toMatch(/17 stories it is watching and published fact-checks/);
    expect(r.line).toMatch(/could not finish just now/);
    expect(r.line).toMatch(/unproven/);
    expect(JSON.stringify(r)).not.toMatch(/gemini|quota|api key/i);
  });
  it("says so when the comparison stopped at a free limit, instead of asking to try again in a minute", () => {
    const r = readReport(base({ text: { ...noWeb, note: "The reading service Echelon uses has reached its free limit, so the claim was not compared with Wikipedia." }, watched: { text: answer(null) } }));
    expect(r.call).toBe("unverified");
    expect(r.line).toMatch(/did not run, because a free limit is reached/);
    expect(r.line).not.toMatch(/try again in a minute/);
  });
  it("still lets a published fact-check decide when no watched story matches", () => {
    const factChecks = [{ claim: "X", publisher: "P", rating: "False", url: "u" }];
    expect(readReport(base({ text: { ...noWeb, factChecks }, watched: { text: answer(null) } })).call).toBe("false_claim");
  });
});

describe("words in an uploaded image", () => {
  it("judges the message by its words, not by how clean the picture looks", () => {
    const ocr = { status: "ok" as const, text: FAKE, confidence: 90 };
    expect(readReport(base({ input: picture, image: cleanImage, ocr, written: noWeb, watched: { image: answer("repeats") } }))).toMatchObject({ call: "known_story", headline: "This is fake" });
    const unknown = readReport(base({ input: picture, image: cleanImage, ocr, written: noWeb, watched: { image: answer(null) } }));
    expect(unknown).toMatchObject({ call: "unverified", severity: "unknown" });
    expect(unknown.line).toMatch(/says nothing about whether its message is true/);
  });
  it("leads with the unread words when the image could not be read", () => {
    const r = readReport(base({ input: picture, image: cleanImage, ocr: { status: "failed", text: "", confidence: 0 } }));
    expect(r).toMatchObject({ call: "words_unread", severity: "unknown", headline: "The words in this image were not checked" });
    expect(r.line).toMatch(/paste the message/);
  });
  it("asks for the message when no words were found", () => {
    const r = readReport(base({ input: picture, image: cleanImage, ocr: { status: "empty", text: "", confidence: 0 } }));
    expect(r.call).toBe("no_signs");
    expect(r.line).toMatch(/type it below/);
  });
  it("drops specks and icons but keeps the paragraphs", () => {
    const w = (text: string, confidence = 90) => ({ text, confidence });
    expect(cleanWords([[{ words: [w("©", 20), w("<")] }], [{ words: [w("Do"), w("NOT"), w("drink")] }, { words: [w("tap"), w("water"), w("~~", 12)] }], [{ words: [w("केस्ट्रेल"), w("बे")] }]]).text).toBe("Do NOT drink\ntap water\n\nकेस्ट्रेल बे");
    expect(cleanWords([[{ words: [w("||", 80)] }]])).toEqual({ text: "", confidence: 0 });
  });
  it("finds the message inside a screenshot, and still sees a denial written around it", async () => {
    const ask = async (t: string) => (t === FAKE ? answer("repeats") : answer(null));
    expect(passages(`Family group\n\n${FAKE}\n\n9:41`)).toContain(FAKE);
    expect((await lookUp(`Family group\n\n${FAKE}`, ask))?.match?.relation).toBe("repeats");
    expect((await lookUp(`This is fake news\n\n${FAKE}`, ask))?.match?.relation).toBe("denies");
  });
});

describe("chance it misleads", () => {
  it("turns confidence in 'likely authentic' around, and leaves the rest alone", () => {
    expect(chanceMisleads({ label: "likely_authentic", probability: 0.94 })).toBe("6%");
    expect(chanceMisleads({ label: "likely_authentic", probability: 1 })).toBe("under 1%");
    expect(chanceMisleads({ label: "coordinated_campaign", probability: 0.97 })).toBe("97%");
  });
});

describe("wording cues", () => {
  it("does not read a banned note as something being hidden", () => {
    const hidden = "Claims it is being hidden from you";
    expect(wordingCues("RBI has banned Rs 500 notes from Monday, exchange them now")).not.toContain(hidden);
    expect(wordingCues("They put chemicals in the water and officials are hiding it")).toContain(hidden);
    expect(wordingCues("Share before they delete this")).toContain(hidden);
  });
  it("finds forward-to-all and urgency, and stays quiet on plain news", () => {
    expect(wordingCues("URGENT!! Forward this to everyone now")).toEqual(expect.arrayContaining(["Asks you to forward it to everyone", "Urgent, alarm wording", "Heavy punctuation"]));
    expect(wordingCues("The council said the road reopens on Monday, according to its website.")).toEqual([]);
  });
});

describe("published fact-checks, matched to the claim", () => {
  const fc = (claim: string, rating: string, url = claim) => ({ claim, claimant: null, claimDate: null, publisher: "Desk", site: null, url, title: null, rating, reviewDate: null, lang: "en" });
  const verdicts = (r: { verdict: string | null }[]) => r.map((x) => x.verdict);
  const chip = [fc("Microchips in jabs", "Misleading"), fc("Vaccine implants a chip", "False"), fc("Chip in vaccine", "Fake")];
  it("does not let a check of a picture decide a claim that mentions no picture", () => {
    const moon = [fc("Live image of the Moon's South Pole.", "Half true")];
    expect(verdicts(rateChecks("Chandrayaan-3 landed near the south pole of the Moon in August 2023", moon, null))).toEqual([null]);
    expect(verdicts(rateChecks("Live image of the Moon's south pole from Chandrayaan-3", moon, null))).toEqual(["misleading"]);
    const last = [fc("Former PM dies at 92. The last picture of him from the hospital.", "Misleading")];
    const same = { checks: last, denies: false, documented: false };
    expect(verdicts(rateChecks("The former PM died in December 2024.", last, same))).toEqual([null]);
    expect(verdicts(rateChecks("Last photo of the former PM in hospital", last, same))).toEqual(["misleading"]);
  });
  it("counts the rating most fact-checkers gave, whatever the wording or language", () => {
    expect(verdicts(rateChecks("टीके में चिप है", chip, { checks: chip, denies: false, documented: false }))).toEqual(["false", "false", null]);
  });
  it("reads a post that denies the rumour as true, and holds back a rating against a well-documented event", () => {
    expect(new Set(verdicts(rateChecks("There is no chip in the vaccine", chip, { checks: chip, denies: true, documented: false })))).toEqual(new Set(["true"]));
    expect(new Set(verdicts(rateChecks("RBI withdrew the 2000 rupee note in 2023", chip, { checks: chip, denies: false, documented: true })))).toEqual(new Set([null]));
  });
  it("a fact-check that does not count leaves the report unproven", () => {
    const factChecks = [{ claim: "X", publisher: "P", rating: "False", url: "u", verdict: null }];
    expect(readReport(base({ text: { ...noWeb, factChecks, factCheckSearched: true } })).call).toBe("unverified");
  });
  it("reads the matcher's answer strictly", () => {
    expect(readAnswer({ same: [0, 0, 7, "1"], denies: "yes" }, 2)).toEqual({ same: [0, 1], denies: false, documented: false });
    expect(readAnswer({ verdict: "false" }, 2)).toBeNull();
  });
});

describe("the second image detector", () => {
  const image = (ai: number | null, own: number) => base({ image: { kind: "image", aiGenerated: ai === null ? off("no quota") : ok(ai), own: ok(own), deepfake: ok(0.1), generators: [], provider: "sightengine" } });
  it("confirms Sightengine, but alone only asks for a person", () => {
    expect(readReport(image(0.73, 0.99)).call).toBe("ai_generated");
    expect(readReport(image(0.02, 0.99)).call).toBe("possibly_ai");
    expect(readReport(image(null, 0.99)).call).toBe("possibly_ai");
    expect(readReport(image(0.02, 0.1)).call).toBe("no_signs");
  });
});

describe("claims compared with trusted sources", () => {
  const WIKI = `{{Infobox officeholder
| name = Droupadi Murmu
| office = President of India
}}
'''Asha Rao''' (born 1958) is the [[President of India|president]] of [[Velmora]].<ref name="a">{{cite news|url=https://pib.gov.in/x|title=T}}</ref> She took office on 25 July 2022.<ref name="a" /> The note {{INR|2,000}} was withdrawn.
== References ==
nothing here to read at all`;
  const passages = readArticle(WIKI).map((p) => ({ page: "Asha Rao", url: "u", ...p }));
  const reading = (text: string, claim: string, verdict = "confirmed", p: unknown = 0) => checkedReadings({ claims: [{ i: 0, verdict, quotes: [{ p, text }], why: "w" }] }, [claim], passages)!;
  it("reads an article into plain paragraphs, with the pages it cites and no reference list", () => {
    const main = passages.find((p) => p.text.startsWith("Asha Rao"))!;
    expect(main.text).toBe("Asha Rao (born 1958) is the president of Velmora. She took office on 25 July 2022. The note ₹2,000 was withdrawn.");
    expect(main.cites.map((c) => c.url)).toEqual(["https://pib.gov.in/x", "https://pib.gov.in/x"]);
    expect(passages.map((p) => p.text).join()).not.toMatch(/nothing here/);
    expect(passages.map((p) => p.text)).toContain("office : President of India".replace(" :", ":"));
  });
  it("drops a quote the article does not contain, whatever the model says", () => {
    expect(reading("Asha Rao is the prime minister of Velmora", "Asha Rao is the prime minister")).toEqual([]);
    expect(reading("She took office on 25 July 2022", "Asha Rao took office in July 2022", "confirmed", 9)).toHaveLength(1);
  });
  it("does not confirm a claim whose year or amount is not beside the quote", () => {
    expect(reading("She took office on 25 July 2022", "Asha Rao took office in July 2021")).toEqual([]);
    expect(missingNumbers("The 2000 rupee note", [{ page: "x", text: "the ₹2,000 note" }])).toEqual([]);
  });
  it("finds the passages with the claim's telling words first", () => {
    expect(bestPassages(["Asha Rao took office in 2022"], passages, 1)[0].text).toMatch(/took office/);
  });
  it("searches fact-checks by every two and three of the telling words", () => {
    expect(pairs(["chip", "note", "GPS"])).toEqual(["chip note", "chip note GPS", "chip GPS", "note GPS"]);
  });
  it("does not call breaking news false because an article has not heard of it", () => {
    expect(tooNewToRefute("BREAKING: the bridge has fallen", ["The bridge opened in 2019"])).toBe(true);
    expect(tooNewToRefute("5G spreads the virus, says a doctor today", ["This is a hoax"])).toBe(false);
    expect(tooNewToRefute("The bridge opened in 2018", ["The bridge opened in 2019"])).toBe(false);
  });
  it("sees the hook beside a true fact, and none in plain news", () => {
    for (const t of ["RBI withdrew the note. Exchange at rbi-exchange.co.in", "GST began in 2017, call 98765 43210", "It is true. Forward this to all your groups", "Update your KYC today"]) expect(baitIn(t)).not.toBeNull();
    for (const t of ["The Reserve Bank of India withdrew the 2000 rupee note from circulation in 2023.", "A 7.8 magnitude earthquake hit Turkey and Syria in February 2023", "India won the final by 7 runs. South Africa lost."]) expect(baitIn(t)).toBeNull();
  });
  const claim = (verdict: "true" | "false" | "unverified") => ({ claim: "X", verdict, confidence: 0.9, why: "Said so.", sourceIds: [] });
  const text = (p: object) => ({ kind: "text" as const, status: "ok" as const, note: null, lang: null, claims: [claim("true")], summary: null, cues: [], sources: [], factChecks: [], provider: "trusted" as const, factCheckSearched: true, ...p });
  it("says the claims check out only when every one is confirmed and nothing is off", () => {
    expect(readReport(base({ text: text({}) })).call).toBe("claims_hold");
    expect(readReport(base({ text: text({ claims: [claim("true"), claim("unverified")] }) })).call).toBe("unverified");
    expect(readReport(base({ text: text({ claims: [claim("true"), claim("false")] }) })).call).toBe("false_claim");
    const bait = readReport(base({ text: text({ caution: "It carries a link." }) }));
    expect(bait).toMatchObject({ call: "unverified", line: "It carries a link." });
  });
  it("is not held back by a fact-check about something else, and does not vouch for a picture", () => {
    const factChecks = [{ claim: "Y", publisher: "P", rating: "False", url: "u", verdict: null }];
    expect(readReport(base({ text: text({ factChecks }) })).call).toBe("claims_hold");
    expect(readReport(base({ text: text({ claims: [], factChecks }) })).call).not.toBe("claims_hold");
    expect(readReport(base({ input: picture, image: cleanImage, written: text({}) })).line).toMatch(/does not show that the image is from that event/);
  });
});
