/**
 * What the stories Echelon already watches say about the words someone brought, in plain words.
 * The verdict of a story is passed on only when the words repeat it (engine/hooks/lookup.ts decides that).
 */
import { deniesClaim } from "@/engine/claims/denial";
import { callOf } from "@/engine/contracts/call";
import { LABEL_EN } from "@/engine/judge/explain";
import type { WatchedAnswer } from "@/workers/protocol";
import type { Severity } from "./verdict";

/** Where the compared words came from. */
export type WordsFrom = "text" | "image" | "video";
export type WatchedCheck = Partial<Record<WordsFrom, WatchedAnswer>>;
export type WatchedMatch = NonNullable<WatchedAnswer["match"]>;

/** A screenshot holds more than the message (names, times, buttons), so its paragraphs are tried one by one too. */
export function passages(text: string): string[] {
  const long = (t: string) => (t.match(/[\p{L}\p{M}\p{N}]+/gu)?.length ?? 0) >= 4;
  const whole = text.replace(/\s+/g, " ").trim();
  const parts = text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => long(p) && p !== whole)
    .sort((a, b) => b.length - a.length);
  return [whole, ...parts.slice(0, 5)];
}

/** Looks the words up, whole first and then by paragraph. Anything in the whole that denies the match still counts. */
export async function lookUp(text: string, ask: (t: string) => Promise<WatchedAnswer | null>): Promise<WatchedAnswer | undefined> {
  let first: WatchedAnswer | undefined;
  const all = passages(text);
  for (const p of all) {
    const a = await ask(p);
    if (!a) return undefined;
    first ??= a;
    if (!a.match) continue;
    const cue = p === all[0] || a.match.relation === "denies" ? null : deniesClaim(all[0], a.match.matchedText);
    return cue ? { ...a, match: { ...a.match, relation: "denies", cue } } : a;
  }
  return first;
}

const short = (t: string) => {
  const s = t.replace(/\s+/g, " ").trim();
  return s.length > 140 ? `${s.slice(0, 140).replace(/\s+\S*$/, "")}…` : s;
};

export interface WatchedReading {
  /** The story's own call, when the words repeat it. */
  carries: "fake" | "misleading" | "looks_real" | "needs_human" | null;
  severity: Severity;
  headline: string;
  line: string;
}

export function readMatch(m: WatchedMatch): WatchedReading {
  const call = m.verdict ? callOf(m.verdict.label, m.verdict.abstained) : "needs_human";
  const kind = m.verdict && !m.verdict.abstained ? LABEL_EN[m.verdict.label].toLowerCase() : "";
  const verdict = { fake: `fake (${kind})`, misleading: `misleading (${kind})`, looks_real: "likely authentic", needs_human: "not proven either way" }[call];
  const story = `“${short(m.claim)}”`;
  const bad = call === "fake" || call === "misleading";
  switch (m.relation) {
    case "repeats":
      return {
        carries: call,
        severity: ({ fake: "fake", misleading: "suspect", looks_real: "clean", needs_human: "unknown" } as const)[call],
        headline: { fake: "This is fake", misleading: "This is misleading", looks_real: "This looks real", needs_human: "Not proven either way yet" }[call],
        line: `It repeats a story Echelon is already watching: ${story}. Echelon's verdict on that story is ${verdict}. ${call === "looks_real" ? "That is a judgement from the evidence, not proof." : "The case file shows why."}`,
      };
    case "changed":
      return {
        carries: null,
        severity: bad ? "suspect" : "unknown",
        headline: "A changed version of a story Echelon knows",
        line: `It is close to ${story}, whose verdict is ${verdict}. Yours gives a different date or number, so that verdict does not carry over: treat your version as unproven.`,
      };
    case "original":
      return {
        carries: null,
        severity: "unknown",
        headline: "This matches the original post, before it was changed",
        line: `Someone later changed it into ${story}, and Echelon's verdict on that version is ${verdict}. That verdict is not about the wording you have.`,
      };
    case "denies":
      return {
        carries: null,
        severity: "unknown",
        headline: "This denies a story Echelon knows",
        line: `The story is ${story}, and Echelon's verdict on it is ${verdict}.${bad ? " Your text says the opposite, which fits that verdict, but the denial itself was not checked." : " The denial itself was not checked."}`,
      };
    case "asks":
      return {
        carries: null,
        severity: "unknown",
        headline: "This asks about a story Echelon knows",
        line: `The story is ${story}. Echelon's verdict on it is ${verdict}.`,
      };
    case "similar":
      return {
        carries: null,
        severity: bad ? "suspect" : "unknown",
        headline: "This is close to a story Echelon knows",
        line: `The story is ${story}, and Echelon's verdict on it is ${verdict}. The words are not the same, so read that story to see if yours makes the same claim.`,
      };
  }
}

/** The match that says most: one whose verdict carries over first, the worst verdict before the rest. */
export function bestMatch(w: WatchedCheck | undefined): { from: WordsFrom; match: WatchedMatch; reading: WatchedReading } | null {
  const rank = (r: WatchedReading) => (r.carries === "fake" ? 5 : r.carries === "misleading" ? 4 : r.carries ? 3 : r.severity === "suspect" ? 2 : 1);
  const all = (["text", "image", "video"] as const).flatMap((from) => {
    const match = w?.[from]?.match;
    return match ? [{ from, match, reading: readMatch(match) }] : [];
  });
  return all.sort((a, b) => rank(b.reading) - rank(a.reading))[0] ?? null;
}
