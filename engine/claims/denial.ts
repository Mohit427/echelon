/**
 * Does a text deny a claim it otherwise resembles? "No poison was found in the Kastrel Bay supply" shares
 * nearly every word with the fake it answers, so closeness alone would hand it the fake's verdict.
 * Reads explicit wording only, in English and Hindi, and compares it with the claim: a word negated in both
 * ("do NOT drink") is agreement, not denial. A denial made without such words is not caught.
 */
import { officialDenial } from "./contradiction";
import { readStance } from "./stance";

const NEGATOR = /^(?:no|not|never|without|cannot|\p{L}+n['’]t)$/u;
const FILLER = new Set("a an the any is are was were be been being has have had to of in on at it its this that there and or".split(" "));
const stem = (w: string) => (/^[a-z]+$/.test(w) && w.length >= 5 ? w.replace(/(ings?|ed|es|s)$/, "") : w).slice(0, 6);

/** Words a negation applies to. "Do not drink it" at the start of a clause is an instruction, so it negates nothing. */
function negated(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const clause of text.toLowerCase().split(/[.,;:!?।\n]+|\b(?:says?|said|please)\b/)) {
    const words = clause.match(/[\p{L}\p{M}\p{N}'’]+/gu) ?? [];
    words.forEach((w, i) => {
      if (w === "नहीं" || w === "नही") {
        // Hindi puts the negator after what it negates, or just before the verb.
        for (const x of [...words.slice(Math.max(0, i - 3), i), ...words.slice(i + 1, i + 2)]) out.set(stem(x), `${x} ${w}`);
        return;
      }
      if (!NEGATOR.test(w)) return;
      if (/^don['’]t$/.test(w) && i === 0) return;
      if (w === "not" && i === 1 && words[0] === "do") return;
      let seen = 0;
      for (let k = i + 1; k < words.length && seen < 3; k++) {
        if (FILLER.has(words[k])) continue;
        seen++;
        out.set(stem(words[k]), `${w} … ${words[k]}`);
      }
    });
  }
  return out;
}

/** The words that deny the claim, quoted back, or null when nothing explicit does. */
export function deniesClaim(text: string, claim: string): string | null {
  const s = readStance(text);
  if (s.stance === "refutes") return readStance(claim).stance === "refutes" ? null : s.cue;
  const official = officialDenial(text);
  if (official && !officialDenial(claim)) return official;
  const theirs = negated(claim);
  const said = new Set((claim.toLowerCase().match(/[\p{L}\p{M}\p{N}'’]+/gu) ?? []).map(stem));
  for (const [w, cue] of negated(text)) if (said.has(w) && !theirs.has(w)) return cue;
  return null;
}
