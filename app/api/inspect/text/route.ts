/**
 * Inspects a text: its claims checked against Google Search by Gemini (with the pages it read),
 * published fact-checks from Google Fact Check Tools, and wording cues found by rules.
 */
import { z } from "zod";
import { relevantChecks, ratingOf } from "@/engine/claims/live";
import { Cache, json, rateLimit, sha256 } from "@/lib/server/guard";
import { checkClaims, hasGemini } from "@/lib/server/gemini";
import { hasFactCheck, searchFactChecks } from "@/lib/server/factcheck";
import { wordingCues } from "@/lib/inspect/cues";
import type { TextInspection } from "@/lib/inspect/types";

export const maxDuration = 60;
const Input = z.object({ text: z.string().trim().min(1).max(4000) });
const cache = new Cache<TextInspection>(200);

export async function POST(req: Request) {
  const limited = rateLimit(req);
  if (limited) return limited;
  const parsed = Input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json(req, { error: "Send {text}, 1 to 4,000 characters." }, { status: 400 });
  const text = parsed.data.text;
  const key = sha256(text);
  const hit = cache.get(key);
  if (hit) return json(req, hit);

  const [grounded, published] = await Promise.all([
    hasGemini() ? checkClaims(text).catch((e: Error) => e) : Promise.resolve(null),
    // A search where every query failed found nothing out, which is not the same as finding no fact-check.
    hasFactCheck() ? searchFactChecks(text).then((r) => (r.problems.length >= r.queries.length && !r.matches.length ? null : r)).catch(() => null) : Promise.resolve(null),
  ]);
  const factChecks = published
    ? relevantChecks({ text, embedding: null }, published.matches)
        .filter((m) => ratingOf(m.rating) !== null)
        .slice(0, 4)
        .map((m) => ({ claim: m.claim, publisher: m.publisher, rating: m.rating, url: m.url }))
    : [];
  const ok = grounded && !(grounded instanceof Error);
  // The reason is for whoever runs the server, not for the person who pasted a message.
  if (grounded instanceof Error) console.warn(`Claim check did not run: ${grounded.message}`);
  const out: TextInspection = {
    kind: "text",
    status: ok ? "ok" : "not_checked",
    note: ok ? null : "The wider web search was not available just now, so news sites were not checked.",
    lang: ok ? grounded.lang : null,
    claims: ok ? grounded.claims : [],
    summary: ok ? grounded.summary : null,
    cues: wordingCues(text),
    sources: ok ? grounded.sources : [],
    factChecks,
    provider: ok ? "gemini" : null,
    factCheckSearched: published !== null,
    sentTo: [hasGemini() ? "Google Gemini (web search)" : null, hasFactCheck() ? "Google Fact Check Tools" : null].filter((s): s is string => s !== null),
  };
  if (ok) cache.set(key, out);
  return json(req, out);
}
