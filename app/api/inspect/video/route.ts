/**
 * Inspects an uploaded video. The browser sends its keyframes, up to eight spread over the clip,
 * plus its sound track as 16 kHz WAV. Frames go to Sightengine's image check (AI-generated and
 * face-swap scores per frame; its video check is not part of the free plan), the sound to
 * Sightengine's AI-speech model (when the plan includes it) and to Gemini for a transcript,
 * whose claims the page then checks.
 */
import { json, rateLimit } from "@/lib/server/guard";
import { checkImage, checkSpeech, hasSightengine, whyNot } from "@/lib/server/sightengine";
import { hasGemini, transcribe } from "@/lib/server/gemini";
import type { FrameScore, Score, TranscriptInspection, VideoInspection } from "@/lib/inspect/types";

export const maxDuration = 60;
const MAX_BODY = 4.4 * 1024 * 1024;
/** Keyframes scored, evenly spread over the clip: enough to see a face swap come and go, within the service quota. */
const MAX_FRAMES = 8;

const no = (note: string): Score => ({ status: "not_checked", score: null, note });
/** A clip's score: its strongest frames (mean of the top third), so a short manipulated stretch still shows. */
function overall(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null).sort((a, b) => b - a);
  if (!v.length) return null;
  const top = v.slice(0, Math.max(1, Math.ceil(v.length / 3)));
  return top.reduce((s, x) => s + x, 0) / top.length;
}

export async function POST(req: Request) {
  const limited = rateLimit(req);
  if (limited) return limited;
  const form = await req.formData().catch(() => null);
  if (!form) return json(req, { error: "Send the video as form data." }, { status: 400 });
  const frames = form.getAll("frames").filter((f): f is File => f instanceof Blob);
  const times = form.getAll("t").map(Number);
  const audio = form.get("audio");
  const size = frames.reduce((s, f) => s + f.size, 0) + (audio instanceof Blob ? audio.size : 0);
  if (size > MAX_BODY) return json(req, { error: "Too much data in one request." }, { status: 413 });
  if (!frames.length) return json(req, { error: "Send 'frames'." }, { status: 400 });

  const sound = audio instanceof Blob && audio.size > 0 ? audio : null;
  const transcript: Promise<TranscriptInspection> = !sound
    ? Promise.resolve({ status: "not_checked", text: null, note: "The video has no sound track this browser could read." })
    : !hasGemini()
      ? Promise.resolve({ status: "not_checked", text: null, note: "Transcription is not set up on this server (no Gemini key)." })
      : transcribe(sound).then(
          (text) => ({ status: "ok" as const, text, note: text ? null : "No speech was heard." }),
          (e) => ({ status: "not_checked" as const, text: null, note: `Transcription failed (${(e as Error).message}).` }),
        );

  let inspection: VideoInspection;
  if (!hasSightengine()) {
    const n = "The video detector is not set up on this server (no Sightengine key).";
    inspection = { kind: "video", frames: [], aiGenerated: no(n), deepfake: no(n), voiceClone: { ...no(n), segments: [] }, mode: "keyframes", provider: null };
  } else {
    const scored: FrameScore[] = [];
    let visualNote: string | null = null;
    let voice: VideoInspection["voiceClone"] = { ...no("No sound track to check."), segments: [] };
    const pick = frames.length <= MAX_FRAMES ? frames.map((_, i) => i) : Array.from({ length: MAX_FRAMES }, (_, i) => Math.round((i * (frames.length - 1)) / (MAX_FRAMES - 1)));
    // One at a time: a free account may refuse requests sent in parallel.
    for (const i of pick) {
      try {
        const r = await checkImage(frames[i], `frame-${i}.jpg`);
        scored.push({ t: Number.isFinite(times[i]) ? times[i] : i, aiGenerated: r.aiGenerated, deepfake: r.deepfake });
      } catch (e) {
        visualNote ??= `Some frames could not be checked: ${whyNot(e)}.`;
      }
    }
    if (sound) {
      try {
        const s = await checkSpeech(sound, "sound.wav");
        if (s.score !== null) voice = { status: "ok", score: s.score, note: null, segments: s.segments };
      } catch (e) {
        voice = { ...no(`The voice-clone check is ${whyNot(e)}.`), segments: [] };
      }
    }
    const ai = overall(scored.map((f) => f.aiGenerated));
    const df = overall(scored.map((f) => f.deepfake));
    inspection = {
      kind: "video",
      frames: scored,
      aiGenerated: ai === null ? no(visualNote ?? "No frame could be scored.") : { status: "ok", score: ai, note: visualNote },
      deepfake: df === null ? no(visualNote ?? "No frame could be scored.") : { status: "ok", score: df, note: visualNote },
      voiceClone: voice,
      mode: "keyframes",
      provider: "sightengine",
    };
  }
  return json(req, { inspection, transcript: await transcript });
}
