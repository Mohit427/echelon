/**
 * The local AI-image detector for the feed watcher: one picture in, one score out. It runs on this
 * app's own machine and nowhere else; no outside service sees the picture. (The upload check on Case
 * File also asks Sightengine; the watcher never does.)
 */
import { Cache, json, rateLimit, sha256 } from "@/lib/server/guard";
import { localAiImage } from "@/lib/server/localImage";

export const maxDuration = 60;
const MAX = 4.4 * 1024 * 1024;
const cache = new Cache<number>(1000);

export async function POST(req: Request) {
  // On a laptop the only caller is the person at it, and one feed can hold a hundred pictures.
  const limited = process.env.VERCEL ? rateLimit(req) : null;
  if (limited) return limited;
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length || bytes.length > MAX) return json(req, { error: "The picture must be under 4.4 MB." }, { status: 413 });
  const key = sha256(bytes);
  const hit = cache.get(key);
  if (hit !== undefined) return json(req, { score: hit });
  const r = await localAiImage(new Blob([bytes]));
  if (!r) return json(req, { error: "The local AI-image detector is not on this machine." }, { status: 503 });
  if (r.score === null) return json(req, { error: r.note ?? "The local AI-image detector could not read this picture." }, { status: 503 });
  cache.set(key, r.score);
  return json(req, { score: r.score });
}
