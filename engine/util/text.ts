/**
 * Language-agnostic tokenizer: lowercases, strips URLs, emoji and punctuation,
 * keeps Latin and Devanagari letters (including combining marks) and digits.
 */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .normalize("NFC")
    .split(/[^\p{L}\p{M}\p{N}#]+/u)
    .map((t) => t.replace(/^#+/, ""))
    .filter((t) => t.length > 1 || /\p{N}/u.test(t));
}

/** Rough script-based language guess, good enough for en/hi routing. */
export function detectLang(text: string): "en" | "hi" {
  let deva = 0;
  let latin = 0;
  for (const ch of text) {
    if (/\p{Script=Devanagari}/u.test(ch)) deva++;
    else if (/[a-zA-Z]/.test(ch)) latin++;
  }
  return deva > latin * 0.5 ? "hi" : "en";
}

/** Normalised token-level edit distance proxy: 1 - Jaccard over token sets. */
export function tokenDistance(a: string, b: string): number {
  const ta = new Set(tokenize(a));
  const tb = new Set(tokenize(b));
  if (ta.size === 0 && tb.size === 0) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return 1 - inter / (ta.size + tb.size - inter);
}

/** Date-like tokens in English or Hindi: 12/03, 2019, "12 March", "Monday", Devanagari digits. */
const DATE_RE =
  /\b(\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?|(19|20)\d{2}|\d{1,2}\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(mon|tues|wednes|thurs|fri|satur|sun)day|today|yesterday|tomorrow)\b|आज|कल|परसों|[०-९]{1,4}|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार/giu;

export function dateTokens(text: string): string[] {
  return (text.match(DATE_RE) ?? []).map((t) => t.toLowerCase());
}
