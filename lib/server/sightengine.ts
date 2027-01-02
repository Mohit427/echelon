/**
 * Sightengine: AI-generated image detection, face-swap deepfake detection, and AI speech.
 * Server only: the secret never reaches the browser. Docs: sightengine.com/docs.
 */
const BASE = "https://api.sightengine.com/1.0";

export const hasSightengine = () => Boolean(process.env.SIGHTENGINE_API_USER && process.env.SIGHTENGINE_API_SECRET);

export class SightengineError extends Error {
  constructor(
    message: string,
    readonly code: number | null,
  ) {
    super(message);
  }
}

interface Raw {
  status: "success" | "failure";
  error?: { type?: string; code?: number; message?: string };
  type?: { ai_generated?: number; deepfake?: number; ai_speech?: number; ai_generators?: Record<string, number> };
  data?: {
    frames?: { info?: { position?: number }; type?: { ai_generated?: number; deepfake?: number } }[];
    audio?: { type?: { ai_speech?: number }; segments?: { ai_speech?: { start_ms: number; end_ms: number; ai_speech: number }[] } };
  };
  segments?: { ai_speech?: { start_ms: number; end_ms: number; ai_speech: number }[] };
}

async function call(path: string, field: "media" | "audio", file: Blob, name: string, models: string, extra: Record<string, string> = {}, timeoutMs = 25_000): Promise<Raw> {
  const form = new FormData();
  form.append(field, file, name);
  form.append("models", models);
  form.append("api_user", process.env.SIGHTENGINE_API_USER!);
  form.append("api_secret", process.env.SIGHTENGINE_API_SECRET!);
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  const res = await fetch(`${BASE}/${path}`, { method: "POST", body: form, signal: AbortSignal.timeout(timeoutMs) });
  const j = (await res.json().catch(() => null)) as Raw | null;
  if (!j) throw new SightengineError(`the detection service answered ${res.status}`, null);
  if (j.status !== "success") throw new SightengineError(j.error?.message ?? `the detection service answered ${res.status}`, j.error?.code ?? null);
  return j;
}

export async function checkImage(file: Blob, name: string) {
  const r = await call("check.json", "media", file, name, "genai,deepfake");
  const gens = Object.entries(r.type?.ai_generators ?? {})
    .map(([n, s]) => ({ name: n, score: s }))
    .sort((a, b) => b.score - a.score);
  return { aiGenerated: r.type?.ai_generated ?? null, deepfake: r.type?.deepfake ?? null, generators: gens };
}

export async function checkSpeech(file: Blob, name: string) {
  const r = await call("audio/check.json", "audio", file, name, "ai_speech");
  return { score: r.type?.ai_speech ?? null, segments: (r.segments?.ai_speech ?? []).map((s) => ({ start: s.start_ms / 1000, end: s.end_ms / 1000, score: s.ai_speech })) };
}

/** Plain words for a failure, for the report's "not checked" line. */
export function whyNot(e: unknown): string {
  const m = (e as Error).name === "TimeoutError" ? "the detection service timed out" : (e as Error).message;
  if (/usage|quota|limit/i.test(m)) return "out of its free checks for now";
  return /plan|upgrade|not (?:available|allowed|enabled)|permission/i.test(m) ? `not included in this Sightengine plan (${m})` : m;
}
