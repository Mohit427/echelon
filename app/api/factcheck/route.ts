/**
 * Live fact-check search: looks the dropped text up in Google's Fact Check Tools
 * (ClaimReview records published by fact-checkers worldwide). Only the text of an
 * item someone drops is sent, never images; the seed demo never calls this.
 * Returns the records as published; deciding whether one is about the same claim,
 * and what its rating means, happens in the engine (engine/claims/live.ts).
 */
import { z } from "zod";
import type { LiveFactCheck } from "@/engine/claims/live";
import { hasFactCheck, searchFactChecks } from "@/lib/server/factcheck";
import { Cache, json, rateLimit, sha256 } from "@/lib/server/guard";

const Input = z.object({ text: z.string().trim().min(1).max(2000) });

export interface FactCheckSearch {
  available: boolean;
  matches: LiveFactCheck[];
  queries: string[];
  note: string | null;
}

const cache = new Cache<FactCheckSearch>();


export async function POST(req: Request) {
  const limited = rateLimit(req);
  if (limited) return limited;
  const parsed = Input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json(req, { error: "Send {text}, 1 to 2,000 characters." }, { status: 400 });
  if (!hasFactCheck()) return json(req, { available: false, matches: [], queries: [], note: "Live fact-check search is not set up on this server." } satisfies FactCheckSearch);

  const id = sha256(parsed.data.text);
  const hit = cache.get(id);
  if (hit) return json(req, hit);

  const { matches, queries, problems } = await searchFactChecks(parsed.data.text);
  const out: FactCheckSearch = { available: true, matches, queries, note: problems.length && !matches.length ? `The fact-check search could not be completed (${problems[0]}).` : null };
  if (!problems.length) cache.set(id, out);
  return json(req, out);
}
