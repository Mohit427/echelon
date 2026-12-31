/**
 * The tool client: how the planner reaches the tool service (services/tools). Three kinds:
 *   httpTools    calls the running service (on the laptop, next to the watcher)
 *   replayTools  answers from a file the service wrote earlier (what the deployed site uses)
 *   recordTools  wraps another client and keeps every answer, to write that file
 * A tool that cannot answer throws ToolUnavailable with the reason; the planner records the step
 * as not checked. Nothing here decides a verdict.
 */

export type ToolName = "near_duplicate" | "ai_image" | "ocr" | "metadata" | "transcript";

export interface NearDuplicateOut {
  matches: { id: string; cosine: number }[];
}
export interface AiImageOut {
  p_ai: number;
}
export interface OcrOut {
  text: string;
  words: number;
  confidence: number;
}
export interface MetadataOut {
  exif: Record<string, string | number>;
  c2pa: { present: boolean; claimGenerator?: string | null; actions?: string[]; valid?: boolean; note?: string | null };
}
export interface TranscriptOut {
  text: string;
  lang: string;
  langProbability: number;
  segments: { start: number; end: number; text: string; noSpeech: number }[];
}

export interface ToolMeta {
  version: string;
  ms: number;
}

export interface ToolClient {
  /** A short name for the footer and the trace: "tool service", "replay of 2026-12-10". */
  readonly provider: string;
  /** Set when the AI-image score comes from another detector than the tool service's probe: why it is shown and not counted. */
  readonly aiNote?: string;
  nearDuplicate(q: { namespace: string; id: string; src: string }): Promise<NearDuplicateOut & ToolMeta>;
  aiImage(src: string): Promise<AiImageOut & ToolMeta>;
  ocr(src: string): Promise<OcrOut & ToolMeta>;
  metadata(src: string): Promise<MetadataOut & ToolMeta>;
  transcript(src: string): Promise<TranscriptOut & ToolMeta>;
}

export class ToolUnavailable extends Error {}

const keyOf = (tool: ToolName, k: string) => `${tool}|${k}`;

/** Calls the tool service. `resolve` turns a feed's media address into a path the service can open. */
export function httpTools(base: string, resolve: (src: string) => string, timeoutMs = 120_000): ToolClient {
  const call = async <T>(route: string, body: object): Promise<T> => {
    let res: Response;
    try {
      res = await fetch(`${base}/${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) {
      throw new ToolUnavailable(`The tool service could not be reached (${(e as Error).message}).`);
    }
    if (res.status === 503 || res.status === 404) throw new ToolUnavailable(((await res.json().catch(() => ({}))) as { detail?: string }).detail ?? `The tool answered ${res.status}.`);
    if (!res.ok) throw new Error(`${route} failed with ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return (await res.json()) as T;
  };
  return {
    provider: "tool service",
    nearDuplicate: (q) => call("near_duplicate", { namespace: q.namespace, id: q.id, path: resolve(q.src) }),
    aiImage: (src) => call("ai_image", { path: resolve(src) }),
    ocr: (src) => call("ocr", { path: resolve(src) }),
    metadata: (src) => call("metadata", { path: resolve(src) }),
    transcript: (src) => call("transcript", { path: resolve(src) }),
  };
}

export type ReplayFile = { provider: string; recordedAt: string; answers: Record<string, unknown> };

/** Answers from a recorded file. A question it was never asked is not checked, never guessed. */
export function replayTools(file: ReplayFile): ToolClient {
  const get = async <T>(tool: ToolName, k: string): Promise<T> => {
    const a = file.answers[keyOf(tool, k)] as (T & { unavailable?: string }) | undefined;
    if (!a) throw new ToolUnavailable(`This ${tool.replace("_", " ")} result was not in the recorded replay.`);
    if (a.unavailable) throw new ToolUnavailable(a.unavailable);
    return a;
  };
  return {
    provider: `replay of ${file.recordedAt.slice(0, 10)} (${file.provider})`,
    nearDuplicate: (q) => get("near_duplicate", `${q.namespace}|${q.id}`),
    aiImage: (src) => get("ai_image", src),
    ocr: (src) => get("ocr", src),
    metadata: (src) => get("metadata", src),
    transcript: (src) => get("transcript", src),
  };
}

/** Keeps every answer (and every "unavailable") of another client, to be written as a replay file. */
export function recordTools(inner: ToolClient): ToolClient & { file(): ReplayFile } {
  const answers: Record<string, unknown> = {};
  const rec =
    <A extends unknown[], T>(tool: ToolName, k: (...a: A) => string, f: (...a: A) => Promise<T>) =>
    async (...a: A): Promise<T> => {
      const key = keyOf(tool, k(...a));
      try {
        const out = await f(...a);
        answers[key] = out;
        return out;
      } catch (e) {
        if (e instanceof ToolUnavailable) answers[key] = { unavailable: e.message };
        throw e;
      }
    };
  const id = (s: string) => s;
  return {
    provider: inner.provider,
    nearDuplicate: rec("near_duplicate", (q: { namespace: string; id: string; src: string }) => `${q.namespace}|${q.id}`, inner.nearDuplicate),
    aiImage: rec("ai_image", id, inner.aiImage),
    ocr: rec("ocr", id, inner.ocr),
    metadata: rec("metadata", id, inner.metadata),
    transcript: rec("transcript", id, inner.transcript),
    file: () => ({ provider: inner.provider, recordedAt: new Date().toISOString(), answers }),
  };
}

/** Each answer once per question: a story is re-verified as it grows, and its old media need not be read again. */
export function memoTools(inner: ToolClient): ToolClient {
  const memo = new Map<string, Promise<unknown>>();
  const m =
    <A extends unknown[], T>(tool: ToolName, k: (...a: A) => string, f: (...a: A) => Promise<T>) =>
    (...a: A): Promise<T> => {
      const key = keyOf(tool, k(...a));
      if (!memo.has(key)) memo.set(key, f(...a));
      return memo.get(key) as Promise<T>;
    };
  const id = (s: string) => s;
  return {
    provider: inner.provider,
    aiNote: inner.aiNote,
    nearDuplicate: m("near_duplicate", (q: { namespace: string; id: string }) => `${q.namespace}|${q.id}`, inner.nearDuplicate),
    aiImage: m("ai_image", id, inner.aiImage),
    ocr: m("ocr", id, inner.ocr),
    metadata: m("metadata", id, inner.metadata),
    transcript: m("transcript", id, inner.transcript),
  };
}
