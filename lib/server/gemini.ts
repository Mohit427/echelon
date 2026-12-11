/**
 * Gemini for the upload inspector: checks a text's claims against Google Search (grounding,
 * with the pages it read as sources), and transcribes speech. Server only.
 */
import { hasGemini } from "./llm";
import type { ClaimCheck, ClaimVerdict } from "@/lib/inspect/types";

export { hasGemini };
const model = () => process.env.GEMINI_MODEL || "gemini-2.5-flash";

interface Raw {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    groundingMetadata?: {
      groundingChunks?: { web?: { uri?: string; title?: string } }[];
      groundingSupports?: { segment?: { text?: string }; groundingChunkIndices?: number[] }[];
    };
  }[];
  error?: { message?: string };
}

async function generate(body: unknown, timeoutMs: number): Promise<Raw> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model()}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = (await res.json().catch(() => ({}))) as Raw;
  // A free key can have a text quota and no Google Search quota.
  if (res.status === 429) throw new Error("this Gemini key has no quota left for it");
  if (!res.ok) throw new Error(`Gemini ${res.status}${j.error?.message ? `: ${j.error.message.slice(0, 160)}` : ""}`);
  return j;
}

const textOf = (r: Raw) => r.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";

const CHECK = `You are a careful fact-checker. Today is ${"{today}"}.
Use Google Search to check the post below. Reply with one JSON object only, no prose around it:
{"lang": "en" | "hi" | "other",
 "summary": one plain sentence a non-expert can follow, saying what you found,
 "claims": [{"claim": a checkable factual claim from the post, quoted or closely paraphrased,
             "verdict": "true" | "false" | "misleading" | "unverified",
             "confidence": 0 to 1,
             "why": one or two sentences naming what the sources say}]}
Rules:
- At most 4 claims. Skip opinions and pure appeals ("share this").
- "false": reliable sources say the opposite or debunk it. "misleading": real facts used out of context, wrong date or place, or exaggerated.
  "true": reliable sources confirm it. "unverified": you found no reliable reporting either way. Places, people or bodies you cannot find
  at all are "unverified", never "false".
- Never invent a source. Base every verdict on what the search returned.`;

const VERDICTS: ClaimVerdict[] = ["true", "false", "misleading", "unverified"];

export interface GroundedCheck {
  lang: string | null;
  summary: string | null;
  claims: ClaimCheck[];
  sources: { title: string; url: string }[];
}

export async function checkClaims(text: string): Promise<GroundedCheck> {
  const r = await generate(
    {
      systemInstruction: { parts: [{ text: CHECK.replace("{today}", new Date().toISOString().slice(0, 10)) }] },
      contents: [{ role: "user", parts: [{ text: `Post:\n"""${text}"""` }] }],
      tools: [{ google_search: {} }],
      generationConfig: { temperature: 0.1 },
    },
    28_000,
  );
  const raw = textOf(r);
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("the checker did not return a reading");
  const j = JSON.parse(m[0]) as { lang?: string; summary?: string; claims?: { claim?: string; verdict?: string; confidence?: number; why?: string }[] };
  const meta = r.candidates?.[0]?.groundingMetadata;
  const chunks = meta?.groundingChunks ?? [];
  const sources = chunks.map((c) => ({ title: (c.web?.title ?? "source").slice(0, 120), url: c.web?.uri ?? "" })).filter((s) => s.url);
  const supports = meta?.groundingSupports ?? [];
  const claims: ClaimCheck[] = (j.claims ?? [])
    .filter((c) => c.claim && VERDICTS.includes(c.verdict as ClaimVerdict))
    .slice(0, 4)
    .map((c) => {
      // A source backs a claim when the checker cited it in a sentence about that claim.
      const words = new Set((c.claim! + " " + (c.why ?? "")).toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []);
      const ids = new Set<number>();
      for (const s of supports) {
        const seg = (s.segment?.text ?? "").toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? [];
        if (seg.filter((w) => words.has(w)).length >= 2) for (const i of s.groundingChunkIndices ?? []) if (i < sources.length) ids.add(i);
      }
      return {
        claim: c.claim!.slice(0, 300),
        verdict: c.verdict as ClaimVerdict,
        confidence: Math.max(0, Math.min(1, Number(c.confidence) || 0)),
        why: (c.why ?? "").slice(0, 500),
        sourceIds: [...ids].slice(0, 4),
      };
    });
  return { lang: j.lang ?? null, summary: j.summary?.slice(0, 400) ?? null, claims, sources: sources.slice(0, 12) };
}

/** Verbatim transcript of a short clip of speech (16 kHz WAV made in the browser). */
export async function transcribe(audio: Blob): Promise<string | null> {
  const data = Buffer.from(await audio.arrayBuffer()).toString("base64");
  const r = await generate(
    {
      contents: [
        {
          role: "user",
          parts: [
            { inline_data: { mime_type: audio.type || "audio/wav", data } },
            { text: "Transcribe the speech in this audio verbatim, in its own language. Reply with the transcript only. If there is no speech, reply exactly NO_SPEECH." },
          ],
        },
      ],
      generationConfig: { temperature: 0 },
    },
    25_000,
  );
  const t = textOf(r).trim();
  return !t || t === "NO_SPEECH" ? null : t.slice(0, 4000);
}
