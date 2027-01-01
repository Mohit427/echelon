/**
 * Google Fact Check Tools search (ClaimReview records), shared by /api/factcheck and the upload inspector.
 */
import { queriesFor, type LiveFactCheck } from "@/engine/claims/live";

const ENDPOINT = "https://factchecktools.googleapis.com/v1alpha1/claims:search";
type Raw = { claims?: { text?: string; claimant?: string; claimDate?: string; claimReview?: { publisher?: { name?: string; site?: string }; url?: string; title?: string; reviewDate?: string; textualRating?: string; languageCode?: string }[] }[] };

export const hasFactCheck = () => Boolean(process.env.GOOGLE_FACTCHECK_KEY);

/** Searches the post's own words, and any extra short queries, best results of each query first. */
export async function searchFactChecks(text: string, extra: string[] = []): Promise<{ matches: LiveFactCheck[]; queries: string[]; problems: string[] }> {
  const key = process.env.GOOGLE_FACTCHECK_KEY!;
  const queries = [...new Set([...queriesFor(text), ...extra])];
  const seen = new Set<string>();
  const found: LiveFactCheck[][] = queries.map(() => []);
  const problems: string[] = [];
  await Promise.all(
    queries.map(async (q, n) => {
      try {
        const res = await fetch(`${ENDPOINT}?${new URLSearchParams({ query: q, pageSize: "8" })}`, { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(6000) });
        if (!res.ok) return problems.push(`search answered ${res.status}`);
        const j = (await res.json()) as Raw;
        for (const c of j.claims ?? [])
          for (const r of c.claimReview ?? []) {
            if (!r.url || !r.textualRating || !c.text || seen.has(r.url)) continue;
            seen.add(r.url);
            found[n].push({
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
  const matches = Array.from({ length: Math.max(0, ...found.map((f) => f.length)) }, (_, i) => found.flatMap((f) => f[i] ?? [])).flat();
  return { matches: matches.slice(0, extra.length ? 60 : 20), queries, problems };
}
