/**
 * The text check, shared by /api/inspect/text and scripts/eval-claims.ts: published fact-checks matched
 * to the claim, and the claim compared with Wikipedia (lib/server/trusted.ts), side by side.
 */
import { wordingCues } from "@/lib/inspect/cues";
import type { TextInspection } from "@/lib/inspect/types";
import { hasFactCheck, searchFactChecks } from "./factcheck";
import { hasGemini, hasGroq, limitedSince } from "./llm";
import { rateChecks, sameClaim } from "./matchClaims";
import { checkTrusted, planCheck } from "./trusted";

/** lib/inspect/verdict.ts looks for "free limit" in it. */
const LIMITED = "The reading service Echelon uses has reached its free limit, so the claim was not compared with Wikipedia. It can clear within a minute, or when the day's allowance resets.";

export async function inspectText(text: string): Promise<TextInspection> {
  const started = Date.now();
  const reader = hasGemini() || hasGroq();
  const plan = reader ? await planCheck(text).catch(() => null) : null;
  const [published, trusted] = await Promise.all([
    hasFactCheck()
      ? searchFactChecks(text, plan?.queries)
          // A search where every query failed found nothing out, which is not the same as finding no fact-check.
          .then((r) => (r.problems.length >= r.queries.length && !r.matches.length ? null : r))
          .then(async (r) => r && rateChecks(text, r.matches, await sameClaim(text, r.matches)))
          .catch(() => null)
      : Promise.resolve(null),
    plan ? checkTrusted(text, plan).catch(() => null) : Promise.resolve(null),
  ]);
  return {
    kind: "text",
    status: trusted ? "ok" : "not_checked",
    note: trusted ? null : limitedSince(started) ? LIMITED : "The comparison with Wikipedia could not finish just now, so the claim was only compared with published fact-checks. Try again in a minute.",
    lang: null,
    claims: trusted?.claims ?? [],
    summary: null,
    cues: wordingCues(text),
    sources: trusted?.sources ?? [],
    factChecks: (published ?? []).slice(0, 4).map((m) => ({ claim: m.claim, publisher: m.publisher, rating: m.rating, url: m.url, verdict: m.verdict })),
    provider: trusted ? "trusted" : null,
    caution: trusted?.caution ?? null,
    factCheckSearched: published !== null,
    sentTo: [hasGemini() ? "Google Gemini" : null, hasFactCheck() ? "Google Fact Check Tools" : null, plan ? "Wikipedia (search words only)" : null].filter((s): s is string => s !== null),
  };
}
