/**
 * Stance: does a post repeat a claim, dispute it, or only ask about it?
 * A debunk names the same places and words as the fake it debunks, so without
 * this a "this is FAKE" post would be scored as spreading the fake.
 *
 * Deterministic cue reading (English and Hindi), no hosted model: the verdict
 * must not depend on a language model. It reads explicit cues only; a post that
 * disputes a claim without saying so (sarcasm, a bare counter-claim) reads as
 * "repeats", the cautious default.
 */
export type Stance = "repeats" | "refutes" | "discusses";

export interface StanceReading {
  stance: Stance;
  /** The words that decided it, quoted back to the person. */
  cue: string | null;
}

// Disputing cues. Word boundaries keep "fakely"-style accidents out; Hindi has no \b, so it is matched bare.
const REFUTE_EN =
  /\b(fake(?: news)?|false|hoax|not true|untrue|rumou?rs?|debunked|fact[- ]?check(?:ed)?|misleading|baseless|no truth|(?:is|it's|its) a lie|do ?n[o']t believe|old (?:photo|picture|video|image|clip)|morphed|photoshopped|edited (?:photo|picture|image)|(?:clarif(?:y|ies|ied)|confirms?) (?:it is|it's|that it is) (?:safe|false|fake)|ignore (?:this|these|the) (?:message|forward|post))\b/i;
const REFUTE_HI = /(फर्जी|फ़र्ज़ी|झूठ|अफवाह|अफ़वाह|गलत खबर|ग़लत खबर|भ्रामक|फेक|निराधार|बेबुनियाद|असत्य)/;
// The same words typed in Latin letters, as most phones do.
const REFUTE_HINGLISH = /\b(jh?oot(?:h|hi|ha|i|a)?|jhut(?:h|hi|ha|i|a)|afwaa?h|farzi|galat (?:khabar|hai))\b/i;
// "This is NOT fake", "no rumour, it's real": a denial of the dispute, which repeats the claim emphatically.
const DENIED = /\b(?:not|no|isn'?t|is ?n[o']t|never)\s+(?:a\s+|an\s+)?(?:fake|false|hoax|rumou?r|lie|untrue)\b|\bnot (?:a )?फर्जी|(?:फर्जी|झूठ|अफवाह) नहीं/i;
// Asking, not telling: an open question about the claim.
const ASK =
  /^(?:\s*(?:is it true|is this true|is this real|can (?:anyone|someone|somebody) (?:confirm|verify)|does anyone know|anyone know|any update|has anyone|क्या यह सच|क्या ये सच|कोई बताए|कोई पुष्टि))/i;

export function readStance(text: string): StanceReading {
  const t = text.trim();
  if (!t) return { stance: "repeats", cue: null };
  if (!DENIED.test(t)) {
    const m = t.match(REFUTE_EN) ?? t.match(REFUTE_HI) ?? t.match(REFUTE_HINGLISH);
    if (m) return { stance: "refutes", cue: m[0] };
  }
  const q = t.match(ASK);
  if (q && /[?？]/.test(t)) return { stance: "discusses", cue: q[0].trim() };
  return { stance: "repeats", cue: null };
}

/**
 * A question that doubts a claim ("Is the rail really closing?", "क्या यह सच में बंद रहेगी?"):
 * wider than readStance's opening phrases, for deciding whether a post spreads a flagged story.
 * Not used by readStance itself, so the seed's verdicts do not move.
 */
export function doubtsClaim(text: string): boolean {
  if (!/[?？]/.test(text)) return false;
  return (
    /\b(really|true|real|confirm(?:ed)?|fake|legit|genuine|official|anyone know|is this|is that)\b/i.test(text) ||
    // "Wasn't the utility saying 6 pm?": a question that sets the claim against what was said before.
    /(?:^|[.!]\s*)(?:wasn'?t|isn'?t|didn'?t|doesn'?t|aren'?t|weren'?t|hasn'?t|haven'?t)\b/i.test(text) ||
    /(सच|असली|पुष्टि|क्या)/.test(text)
  );
}
