/**
 * Reads an uploaded text: language, the checkable claims in it, and an English or
 * Hindi translation. Context for the reader only; the verdict never depends on it.
 */
import { z } from "zod";
import { askJson } from "@/lib/server/llm";
import { Cache, json, rateLimit, sha256 } from "@/lib/server/guard";

const Input = z.object({ text: z.string().trim().min(1).max(2000) });
const Answer = z.object({
  lang: z.enum(["en", "hi"]),
  claims: z.array(z.string().min(3).max(300)).max(5),
  translation: z.string().max(4000).nullable(),
});
export type AnalyzeTextResult = z.infer<typeof Answer> & { source: "gemini" | "groq" | "template"; note: string | null };

const cache = new Cache<AnalyzeTextResult>();

const SYSTEM = `You read one social-media post for a fact-checking tool. Reply with JSON only:
{"lang": "en" | "hi", "claims": string[], "translation": string | null}
- lang: the post's main language (Hindi in Devanagari or romanised counts as "hi").
- claims: up to 3 short, checkable factual claims, quoted or closely paraphrased from the post. No opinions. Add nothing the post does not say.
- translation: the full post in English if it is Hindi, in Hindi (Devanagari) if it is English.
Never judge whether a claim is true.`;

function template(text: string): AnalyzeTextResult {
  const deva = (text.match(/[ऀ-ॿ]/g) ?? []).length;
  const claims = text
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20)
    .slice(0, 3);
  return { lang: deva > text.length * 0.2 ? "hi" : "en", claims, translation: null, source: "template", note: null };
}

export async function POST(req: Request) {
  const limited = rateLimit(req);
  if (limited) return limited;
  const parsed = Input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json(req, { error: "Send {text}, 1 to 2,000 characters." }, { status: 400 });
  const key = sha256(parsed.data.text);
  const hit = cache.get(key);
  if (hit) return json(req, hit);

  const r = await askJson(SYSTEM, parsed.data.text, (raw) => Answer.safeParse(raw).data ?? null);
  const out: AnalyzeTextResult =
    r.value !== null
      ? { ...r.value, source: r.source, note: null }
      : { ...template(parsed.data.text), note: `Sentences split by rule; no translation (${r.tried.join("; ")}).` };
  if (r.value !== null) cache.set(key, out);
  return json(req, out);
}
