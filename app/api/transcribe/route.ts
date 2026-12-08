/**
 * Transcribes a short audio clip (16 kHz mono WAV made in the browser, 4 MB or
 * less) with Groq Whisper. Without a key or on failure it says so: the transcript
 * is then "not checked", never guessed.
 */
import { Cache, json, rateLimit, sha256 } from "@/lib/server/guard";
import { hasGroq, whisper } from "@/lib/server/llm";

const MAX = 4 * 1024 * 1024;
export type TranscribeResult = { text: string | null; language: string | null; source: "groq" | "none"; note: string | null };
const cache = new Cache<TranscribeResult>(100);

export async function POST(req: Request) {
  const limited = rateLimit(req);
  if (limited) return limited;
  const form = await req.formData().catch(() => null);
  const file = form?.get("audio");
  if (!(file instanceof Blob)) return json(req, { error: "Send the audio as form field 'audio'." }, { status: 400 });
  if (file.size > MAX) return json(req, { error: "Audio must be 4 MB or less." }, { status: 413 });
  if (!/^audio\//.test(file.type)) return json(req, { error: "That is not an audio file." }, { status: 415 });

  const key = sha256(new Uint8Array(await file.arrayBuffer()));
  const hit = cache.get(key);
  if (hit) return json(req, hit);
  if (!hasGroq()) return json(req, { text: null, language: null, source: "none", note: "No Groq key is set on this server, so the audio was not transcribed." } satisfies TranscribeResult);
  try {
    const r = await whisper(file, "clip.wav");
    const out: TranscribeResult = { text: r.text || null, language: r.language ?? null, source: "groq", note: r.text ? null : "Whisper heard no speech." };
    cache.set(key, out);
    return json(req, out);
  } catch (e) {
    const msg = (e as Error).name === "TimeoutError" ? "timed out after 8 s" : (e as Error).message;
    return json(req, { text: null, language: null, source: "none", note: `Transcription failed (${msg}).` } satisfies TranscribeResult);
  }
}
