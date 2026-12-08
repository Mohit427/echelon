/**
 * Rewords a verdict in plain English and Hindi. The verdict itself is recomputed
 * here by our judge from the evidence; the language model only chooses words.
 * Its answer is rejected if it brings in any number the evidence does not contain.
 */
import { z } from "zod";
import { Evidence } from "@/engine/contracts";
import { judge } from "@/engine/judge/judge";
import { Cache, json, rateLimit, sha256 } from "@/lib/server/guard";
import { askJson } from "@/lib/server/llm";

const Input = z.object({ evidence: z.array(Evidence).min(1).max(60) });
const Answer = z.object({ en: z.string().min(20).max(900), hi: z.string().min(10).max(1200) });
export type ExplainResult = { label: string; probability: number; abstained: boolean; en: string; hi: string; source: "gemini" | "groq" | "template"; note: string | null };

const cache = new Cache<ExplainResult>();

const SYSTEM = `You explain a fact-checking verdict to an ordinary reader. You get the verdict and the evidence records.
Reply with JSON only: {"en": string, "hi": string}
- en: at most 3 short sentences in plain English. hi: the same in simple Hindi (Devanagari).
- Use only facts present in the verdict and the evidence. Do not add names, places, dates, numbers or causes that are not there.
- Keep the verdict exactly as given. Never soften, strengthen or change it.
- Records with status "not_checked" were not run: say so if relevant, never treat them as findings.`;

const numbers = (s: string) => s.match(/\d+(?:[.,]\d+)?/g) ?? [];

export async function POST(req: Request) {
  const limited = rateLimit(req);
  if (limited) return limited;
  const parsed = Input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json(req, { error: "Send {evidence}: the story's evidence records." }, { status: 400 });
  const ev = parsed.data.evidence;
  const v = judge(ev);
  const base = { label: v.label, probability: v.probability, abstained: v.abstained };
  const key = sha256(JSON.stringify(ev));
  const hit = cache.get(key);
  if (hit) return json(req, hit);

  const facts = JSON.stringify({ verdict: { ...base, explanation: v.explanationEn }, evidence: ev.map((e) => ({ agent: e.agent, signal: e.signal, status: e.status, direction: e.direction, reason: e.reason })) });
  // Numbers the answer may use: those already in the verdict, its template or the evidence.
  const allowed = new Set([...numbers(facts), ...numbers(v.explanationHi), String(Math.round(v.probability * 100))]);
  let rejected = "";
  const r = await askJson(SYSTEM, facts, (raw) => {
    const a = Answer.safeParse(raw).data;
    if (!a) return null;
    const extra = numbers(a.en).filter((n) => !allowed.has(n));
    if (extra.length) {
      rejected = `the reworded text added numbers not in the evidence (${extra.join(", ")})`;
      return null;
    }
    return a;
  });
  const out: ExplainResult =
    r.value !== null
      ? { ...base, ...r.value, source: r.source, note: null }
      : { ...base, en: v.explanationEn, hi: v.explanationHi, source: "template", note: `Template wording kept (${[...r.tried, rejected].filter(Boolean).join("; ")}).` };
  if (r.value !== null) cache.set(key, out);
  return json(req, out);
}
