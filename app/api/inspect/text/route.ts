/**
 * Inspects a text: its claims compared with published fact-checks and with Wikipedia
 * (lib/server/inspectText.ts), and wording cues found by rules.
 */
import { z } from "zod";
import { Cache, json, rateLimit, sha256 } from "@/lib/server/guard";
import { inspectText } from "@/lib/server/inspectText";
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

  const out = await inspectText(text);
  if (out.status === "ok" && out.factCheckSearched) cache.set(key, out);
  return json(req, out);
}
