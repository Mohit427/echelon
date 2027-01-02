/**
 * Outside language models, used only for wording and reading: never for a verdict.
 * Gemini first, Groq as the fallback. Each call has an 8-second limit; when both
 * fail or no key is set, the caller falls back to its template.
 */
import { TIMEOUT_MS } from "./guard";

export type Source = "gemini" | "groq";

export const hasGemini = () => Boolean(process.env.GEMINI_API_KEY);
export const hasGroq = () => Boolean(process.env.GROQ_API_KEY);

/** Each model has its own free quota, so when one is out or busy the next one answers. */
const main = () => process.env.GEMINI_MODEL || "gemini-2.5-flash";
const MODELS = {
  main: () => [main(), "gemini-3-flash-preview"],
  /** Matching fact-checks has no second reader to stay apart from, so any model may step in. */
  match: () => [main(), "gemini-3.1-flash-lite", "gemini-3-flash-preview"],
  /** A second reading must not be the main model agreeing with itself; Google serves "gemini-2.5-flash" as 3.5-flash-lite. */
  second: () => ["gemini-3.1-flash-lite", "gemini-3-flash-preview"],
  /** Small jobs, kept off the main model's 15 requests a minute. */
  fast: () => ["gemini-3.1-flash-lite", main()],
};
export type Role = keyof typeof MODELS;

let limitAt = 0;
/** Whether Gemini has refused for its free limit since this moment (ms). */
export const limitedSince = (t: number) => limitAt >= t;

async function gemini(system: string, user: string, role: Role): Promise<string> {
  const tried: string[] = [];
  for (const model of [...new Set(MODELS[role]())]) {
    try {
      return await geminiModel(model, system, user);
    } catch (e) {
      tried.push(`${model} ${(e as Error).message}`);
    }
  }
  if (tried.length && tried.every((t) => t.endsWith("Gemini 429"))) limitAt = Date.now();
  throw new Error(tried.join("; "));
}

async function geminiModel(model: string, system: string, user: string): Promise<string> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text) throw new Error("Gemini returned nothing");
  return text;
}

async function groq(system: string, user: string): Promise<string> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content ?? "";
  if (!text) throw new Error("Groq returned nothing");
  return text;
}

/**
 * Ask for JSON and validate it. Returns null (with the reasons) when no provider
 * produced valid output, so the route can fall back to its template.
 */
export async function askJson<T>(system: string, user: string, parse: (raw: unknown) => T | null, role: Role = "main"): Promise<{ value: T; source: Source } | { value: null; tried: string[] }> {
  const tried: string[] = [];
  const providers: [Source, boolean, (system: string, user: string, role: Role) => Promise<string>][] = [
    ["gemini", hasGemini(), gemini],
    ["groq", hasGroq(), groq],
  ];
  for (const [name, available, call] of providers) {
    if (!available) {
      tried.push(`${name}: no key set`);
      continue;
    }
    try {
      const v = parse(JSON.parse(await call(system, user, role)));
      if (v) return { value: v, source: name };
      tried.push(`${name}: answer failed validation`);
    } catch (e) {
      tried.push(`${name}: ${(e as Error).name === "TimeoutError" ? "timed out after 8 s" : (e as Error).message}`);
    }
  }
  return { value: null, tried };
}

/** Groq Whisper. Throws on failure; the route turns that into "not checked". */
export async function whisper(audio: Blob, filename: string): Promise<{ text: string; language?: string }> {
  const form = new FormData();
  form.append("file", audio, filename);
  form.append("model", process.env.GROQ_WHISPER_MODEL || "whisper-large-v3-turbo");
  form.append("response_format", "verbose_json");
  const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Groq Whisper ${res.status}`);
  const data = (await res.json()) as { text?: string; language?: string };
  return { text: (data.text ?? "").trim(), language: data.language };
}
