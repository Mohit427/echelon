/**
 * Live fact-check search: looks the dropped text up in Google's Fact Check Tools
 * (ClaimReview records published by fact-checkers worldwide). Only the text of an
 * item someone drops is sent, never images; the seed demo never calls this.
 * Returns the records as published; deciding whether one is about the same claim,
 * and what its rating means, happens in the engine (engine/claims/live.ts).
 */
import { z } from "zod";
import { queriesFor, type LiveFactCheck } from "@/engine/claims/live";
import { Cache, json, rateLimit, sha256 } from "@/lib/server/guard";

const Input = z.object({ text: z.string().trim().min(1).max(2000) });

export interface FactCheckSearch {
  available: boolean;
  matches: LiveFactCheck[];
  queries: string[];
  note: string | null;
}

const cache = new Cache<FactCheckSearch>();
const ENDPOINT = "https://factchecktools.googleapis.com/v1alpha1/claims:search";

type Raw = { claims?: { text?: string; claimant?: string; claimDate?: string; claimReview?: { publisher?: { name?: string; site?: string }; url?: string; title?: string; reviewDate?: string; textualRating?: string; languageCode?: string }[] }[] };

export async function POST(req: Request) {
  const limited = rateLimit(req);
  if (limited) return limited;
  const parsed = Input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json(req, { error: "Send {text}, 1 to 2,000 characters." }, { status: 400 });
  const key = process.env.GOOGLE_FACTCHECK_KEY;
  if (!key) return json(req, { available: false, matches: [], queries: [], note: "Live fact-check search is not set up on this server." } satisfies FactCheckSearch);

  const id = sha256(parsed.data.text);
  const hit = cache.get(id);
  if (hit) return json(req, hit);

  const queries = queriesFor(parsed.data.text);
  const seen = new Set<string>();
  const matches: LiveFactCheck[] = [];
  const problems: string[] = [];
  await Promise.all(
    queries.map(async (q) => {
      try {
        const res = await fetch(`${ENDPOINT}?${new URLSearchParams({ query: q, pageSize: "8" })}`, { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(6000) });
        if (!res.ok) return problems.push(`search answered ${res.status}`);
        const j = (await res.json()) as Raw;
        for (const c of j.claims ?? [])
          for (const r of c.claimReview ?? []) {
            if (!r.url || !r.textualRating || !c.text || seen.has(r.url)) continue;
            seen.add(r.url);
            matches.push({
              claim: c.text.slice(0, 500),
              claimant: c.claimant ?? null,
              claimDate: c.claimDate ?? null,
              publisher: r.publisher?.name ?? r.publisher?.site ?? "A fact-checker",
              site: r.publisher?.site ?? null,
              url: r.url,
              title: r.title?.slice(0, 300) ?? null,
              rating: r.textualRating.slice(0, 120),
              reviewDate: r.reviewDate ?? null,
              lang: r.languageCode ?? null,
            });
          }
      } catch (e) {
        problems.push((e as Error).message);
      }
    }),
  );
  const out: FactCheckSearch = { available: true, matches: matches.slice(0, 20), queries, note: problems.length && !matches.length ? `The fact-check search could not be completed (${problems[0]}).` : null };
  if (!problems.length) cache.set(id, out);
  return json(req, out);
}
