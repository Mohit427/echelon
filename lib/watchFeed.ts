import type { Call } from "@/engine/contracts/call";
import type { Evidence, VerdictLabel } from "@/engine/contracts";
import type { Explanation } from "@/engine/explain/templates";
import type { FeedPost, TraceRow } from "@/lib/feed";

/** Where the watcher reads from: a file played forward on its own clock, or an address read again and again. */
export type FeedSource = { kind: "file"; name: string; text: string } | { kind: "url"; url: string };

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
  /** Feed time it was first called Fake or Misleading. */
  flaggedAt: number | null;
}

export type FeedEvent =
  | { type: "stage"; line: string; progress: number | null }
  /** The first look at the feed: which of its fields were read as what. */
  | { type: "opened"; name: string; total: number | null; fields: { field: string; from: string }[]; missing: string[]; meaning: boolean }
  /** One read: the posts that were new, and every story as it now stands. */
  | { type: "read"; posts: FeedPost[]; stories: LiveStory[]; storyOf: Record<string, string>; now: number; at: number; done: boolean; setAside: number }
  | { type: "error"; line: string; fatal: boolean };

export interface FeedApi {
  watch(source: FeedSource, onEvent: (e: FeedEvent) => void): Promise<void>;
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
