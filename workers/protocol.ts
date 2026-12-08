/** Shapes that cross the worker boundary. Plain, structured-cloneable data only. */
import type { Account, Narrative, Platform, Post } from "@/engine/contracts";
import type { NarrativeSummary } from "@/engine/runtime/engine";

export interface LoadProgress {
  /** 0..1, computed from bytes actually received and work actually done. */
  progress: number;
  line: string;
}

export interface LoadResult {
  simStart: number;
  simEnd: number;
  totalPosts: number;
  accounts: Account[];
  /** Media srcs that are labelled placeholders (pending real assets). */
  placeholderSrcs: string[];
  model: string;
}

export interface FeedItem {
  post: Post;
  narrativeId: string;
  /** Joined an existing narrative or started a new candidate. */
  kind: "joined" | "created";
  score: number;
  /** Narrative was active (not a candidate) right after this post. */
  active: boolean;
}

export type AlertKind = "new_narrative" | "merge" | "hop" | "surge";

export interface Alert {
  id: string;
  kind: AlertKind;
  t: number;
  narrativeId: string;
  title: string;
  detail: string;
  platforms?: Platform[];
}

export interface TickResult {
  now: number;
  ingested: number;
  done: boolean;
  feed: FeedItem[];
  alerts: Alert[];
  narratives: NarrativeSummary[];
  candidates: number;
}

export interface EngineApi {
  load(onProgress: (p: LoadProgress) => void): Promise<LoadResult>;
  tick(t: number): TickResult;
  narrative(id: string): Narrative | null;
  posts(ids: string[]): Post[];
  reset(): void;
}
