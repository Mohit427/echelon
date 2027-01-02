import type { Call } from "@/engine/contracts/call";
import type { Evidence, VerdictLabel } from "@/engine/contracts";
import type { Explanation } from "@/engine/explain/templates";
import type { Reach } from "@/engine/watch/watcher";
import type { FeedPost, TraceRow } from "@/lib/feed";

/** Where the watcher reads from: a file played forward on its own clock, or an address read again and again. */
export type FeedSource =
  /** pictures: files picked together with the feed, found by the paths it gives. base: where its paths start, for a feed served by a site. */
  { kind: "file"; name: string; text: string; pictures?: { path: string; file: Blob }[]; base?: string } | { kind: "url"; url: string };

/** What was found out about one picture of a story, in plain lines. */
export interface PictureNote {
  src: string | null;
  name: string;
  type: "image" | "video" | "audio";
  lines: string[];
}
export interface PictureCounts {
  read: number;
  videos: number;
  failed: number;
}
/** Uploads use the same line (docs/eval/ai-image-second-detector.md): under it says nothing, over it says "possibly", never more. */
export const AI_LINE = (p: number) =>
  p >= 0.65 ? `Possibly AI-made: the Community Forensics detector gives ${Math.round(p * 100)}%. It never decides alone, because it also gives 99% to one real photo we tested.` : `The Community Forensics detector does not flag it as AI-made (${Math.round(p * 100)}%; it flags from 65%). It misses some.`;

export interface LiveStory {
  id: string;
  claim: string;
  call: Call;
  label: VerdictLabel;
  /** Signals that spoke against it, strongest first. */
  signals: string[];
  probability: number;
  explanation: Explanation;
  trace: TraceRow[];
  priority: number | null;
  why: string | null;
  postIds: string[];
  /** Posts that carry the flag. Denials, questions and the genuine original do not. */
  spreading: string[];
  pictures: PictureNote[];
  /** Feed time it was first called Fake or Misleading. */
  flaggedAt: number | null;
}

export type FeedEvent =
  | { type: "stage"; line: string; progress: number | null }
  /** The first look at the feed: which of its fields were read as what. */
  | { type: "opened"; name: string; total: number | null; fields: { field: string; from: string }[]; missing: string[]; meaning: boolean }
  /** One read: the posts that were new, and every story as it now stands. */
  | { type: "read"; posts: FeedPost[]; stories: LiveStory[]; storyOf: Record<string, string>; now: number; at: number; done: boolean; setAside: number; reach: Reach; pictures: PictureCounts }
  | { type: "error"; line: string; fatal: boolean };

export interface FeedApi {
  /** keyframe: a video frame has to be taken by the page; a worker has no video element. */
  watch(source: FeedSource, onEvent: (e: FeedEvent) => void, keyframe: (video: Blob) => Promise<Blob | null>): Promise<void>;
  pause(on: boolean): void;
  /** Read the rest of a file at once. */
  hurry(): void;
  stop(): void;
}

/** What kind of flag it is, from the evidence that led to it. */
export function flagKind(label: VerdictLabel, signals: string[], fallback: string): string {
  if (label !== "false_claim") return fallback;
  if (signals.some((s) => s === "fact_check_match" || s === "live_fact_check")) return fallback;
  if (signals.includes("contradiction")) return "Denied by an official account";
  if (signals.includes("facts_changed")) return "Facts changed on the way";
  if (signals.includes("known_scam")) return "Built like a known scam or false cure";
  return fallback;
}
export const against = (ev: Evidence[]) => ev.filter((e) => e.status === "ok" && e.direction === "supports_false" && e.strength > 0).sort((a, b) => b.strength - a.strength).map((e) => e.signal);
