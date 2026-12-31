/**
 * Contradiction check: does an official account in the same feed deny what a story claims, or
 * say the same thing? Officials are verified accounts. "Same claim" is judged by meaning (the
 * e5 vectors the clusterer already has), "deny" by explicit cues: the general dispute cues of
 * readStance plus the ways officials word a denial ("no closure is planned", "the notice is not
 * ours", "has issued no order"). Without an explicit denial an official post can only confirm,
 * and only when it says nearly the same thing.
 */
import { cosine } from "../narratives/features";
import { readStance } from "./stance";
import { nameSpans } from "../narratives/autonames";

export interface Statement {
  postId: string;
  text: string;
  embedding: Float32Array;
}

export interface ContradictionResult {
  kind: "refuted" | "confirmed";
  official: Statement & { handle: string };
  claim: Statement;
  cosine: number;
  /** The words the claim and the official post share. */
  shared?: string[];
  cue: string | null;
}

const OFFICIAL_DENIAL =
  /\b(?:no|not any)\s+(?:\w+\s+){0,3}(?:is|are|was|were|has been|have been)\s+(?:planned|issued|announced|ordered|scheduled|recommended|sent|approved|found|reported)\b|\b(?:is|are|was|were)\s+not\s+(?:ours|official|from us|genuine|authentic|real)\b|\b(?:has|have|had|did)\s+(?:not|never)\s+(?:issued|announced|ordered|recommended|sent|said|approved|released|made)\b|\b(?:has|have)\s+(?:issued|sent|announced|made|released|approved|ordered)\s+no\b|\bno\s+such\s+\w+|\b(?:is|are)\s+(?:safe|normal|open as usual|running normally|operating normally)\b/i;

/** How Hindi notices word a denial: "ऐसा कोई आदेश नहीं", "जारी नहीं किया", "निराधार है". */
const OFFICIAL_DENIAL_HI = /(?:ऐसा|ऐसी|ऐसे|इस तरह का|इस तरह की)\s+कोई|कोई\s+(?:[\p{L}\p{M}]+\s+){1,4}नहीं\s+(?:है|हैं|था|किया|की|दिया|दी|लिया|हुआ|हुई|मिला|मिली|भेजा)|(?:जारी|घोषित|बंद|रद्द)\s+नहीं|नहीं\s+(?:किया|की|दिया|दी|हुआ|हुई|भेजा|भेजी|मिला|मिली)|(?:निराधार|बेबुनियाद|असत्य|खंडन)|(?:सुरक्षित|सामान्य)\s+(?:है|हैं)/u;

export function officialDenial(text: string): string | null {
  const s = readStance(text);
  if (s.stance === "refutes") return s.cue;
  return text.match(OFFICIAL_DENIAL)?.[0] ?? text.match(OFFICIAL_DENIAL_HI)?.[0] ?? null;
}

const STOP = new Set(
  "the a an and or but of in on at to for from by with about into over after before this that these those it its is are was were be been being has have had do does did will would can could should may might must not no all any some every each our your their his her them they we you he she who what when where which why how there here than then also only just very more most such same own new old today tonight tomorrow morning evening says said say official notice update please share now from".split(" "),
);
/** Hindi words that say how, not what. Three letters or more: shorter ones never get this far. */
const STOP_HI = new Set("और लेकिन नहीं नही कोई सभी यहां वहां आज कल अभी लिए साथ बाद पहले तक गया गई गए किया दिया रहा रही रहे होगा होगी सूचना कृपया सबको बताओ शेयर करें खबर संदेश ब्रेकिंग अपने अपना इसके उसके जाएं जाए वाले वाली".split(" "));
const HINDI = /\p{Script=Devanagari}/u;
/** Content words, cut to five letters so "demolition" and "demolished" meet. Words in every post of the city are left out by the caller. */
export function contentStems(text: string): Set<string> {
  const out = new Set<string>();
  // Vowel signs are marks, not letters: without \p{M} every Hindi word falls apart at its first one.
  for (const w of text.toLowerCase().normalize("NFC").match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
    if (HINDI.test(w) ? w.length >= 3 && !STOP_HI.has(w) : w.length >= 4 && !STOP.has(w)) out.add(w.slice(0, 5));
  return out;
}

/** Stems the claim and the official post share, beyond the ones common to the whole feed. */
function shared(a: string, b: string, common: Set<string>): string[] {
  const A = contentStems(a);
  return [...contentStems(b)].filter((w) => A.has(w) && !common.has(w));
}

/** Shared stems that come from names (places, agencies, people), which say where, not what. */
function nameStems(...texts: string[]): Set<string> {
  const out = new Set<string>();
  for (const t of texts) {
    for (const n of nameSpans(t)) for (const w of contentStems(n)) out.add(w);
    // A notice opens with who is speaking ("वेस्टगेट स्कूल: ..."). Hindi has no capitals to tell a name by.
    for (const w of contentStems(t.match(/^([^:.!?।]{3,48}):\s/u)?.[1] ?? "")) if (HINDI.test(w)) out.add(w);
  }
  return out;
}

/** About the same thing: some shared content beyond names, and enough shared words overall (names count once). */
function sameSubject(a: string, b: string, common: Set<string>): string[] | null {
  const sh = shared(a, b, common);
  const names = nameStems(a, b);
  const content = sh.filter((w) => !names.has(w));
  const score = content.length + (content.length < sh.length ? 1 : 0);
  return content.length >= 1 && score >= CONTRADICTION.minShared ? sh : null;
}

export const CONTRADICTION = {
  /** Shared words a denial needs: at least one content word, names counting once at most. */
  minShared: 2,
  /** Meaning close enough that a denial is about this claim. */
  refuteCos: 0.85,
  /** Meaning close enough that an official post confirms the claim. */
  confirmCos: 0.93,
  /** A Hindi denial of an English claim shares no words with it: meaning alone, closer, and only within one story. */
  acrossScriptsCos: 0.87,
};

/** The strongest official denial of any of the claims, else the closest confirmation, else null. */
export function contradiction(claims: Statement[], officials: (Statement & { handle: string })[], common: Set<string> = new Set(), sameStory: Set<string> = new Set()): ContradictionResult | null {
  let refute: ContradictionResult | null = null;
  let confirm: ContradictionResult | null = null;
  for (const o of officials) {
    const cue = officialDenial(o.text);
    for (const c of claims) {
      if (c.postId === o.postId) continue;
      const cos = cosine(c.embedding, o.embedding);
      if (cos < CONTRADICTION.refuteCos) continue;
      const across = HINDI.test(c.text) !== HINDI.test(o.text);
      const sh = sameSubject(c.text, o.text, common) ?? (across && cue && sameStory.has(o.postId) && cos >= CONTRADICTION.acrossScriptsCos ? [] : null);
      if (!sh) continue;
      if (cue && (!refute || cos > refute.cosine)) refute = { kind: "refuted", official: o, claim: c, cosine: cos, cue, shared: sh };
      if (!cue && cos >= CONTRADICTION.confirmCos && (!confirm || cos > confirm.cosine)) confirm = { kind: "confirmed", official: o, claim: c, cosine: cos, cue: null, shared: sh };
    }
  }
  return refute ?? confirm;
}
