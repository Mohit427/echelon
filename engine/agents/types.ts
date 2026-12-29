import type { Account, AgentName, Evidence, Post } from "../contracts";
import type { Journey } from "../lineage/journey";
import type { EnginePost } from "../narratives/features";
import type { LiveMatch } from "../claims/live";
import type { StanceReading } from "../claims/stance";
import type { ToolClient } from "../agent/tools";
import type { JudgeWeights } from "../judge/judge";

export interface ArchiveImage {
  id: string;
  src: string;
  sha256: string;
  year: number;
  outlet: string;
  caption: string;
  phash: string;
  dhash: string;
  variants: string[];
}

export interface FactCheckRecord {
  id: string;
  lang: "en" | "hi";
  claim: string;
  rating: "false" | "misleading" | "true";
  summary: string;
  published: string;
  outlet: string;
  entities: string[];
  embedding: number[];
}

export interface ElaResult {
  /** 95th percentile block error over the median: high means some regions compress unlike the rest. */
  ratio: number;
  /** PNG data URL of the error map, same aspect as the image. */
  heatmap: string;
}

export interface ExifResult {
  present: boolean;
  software?: string;
  camera?: string;
  taken?: string;
}

/** Everything the agents may look at for one story. I/O-bound checks are injected by the host. */
export interface StoryContext {
  storyId: string;
  posts: EnginePost[];
  journey: Journey;
  accounts: Map<string, Account>;
  simStart: number;
  archive: ArchiveImage[];
  factChecks: FactCheckRecord[];
  ela?: (src: string) => Promise<ElaResult>;
  exif?: (post: Post) => Promise<ExifResult | null>;
  /**
   * Published fact-checks found by searching an upload's text (never set for the seed feed).
   * status "unavailable" when the search is not set up, "failed" when it could not be reached.
   */
  live?: { status: "ok" | "unavailable" | "failed"; postId: string; searched: number; matches: LiveMatch[]; note: string | null };
  /** How the post stands to the claim, when the host read it against the post it answers (never set for the seed feed). */
  stance?: StanceReading;
  /** The tool service (or its replay), for the planner's media chains. */
  tools?: ToolClient;
  /** Near-duplicate index namespace: one per feed. */
  namespace?: string;
  /** Meaning vectors for text the tools read (OCR, transcripts). */
  embed?: (text: string) => Promise<Float32Array | null>;
  /** Judge weights to use (default: the seed's). Feeds use weights trained on the dev feed. */
  weights?: JudgeWeights;
  /** Posts by official (verified) accounts seen so far in this feed, for the contradiction check. */
  officials?: () => { postId: string; handle: string; text: string; embedding: Float32Array }[];
}

export interface AgentRun {
  name: AgentName;
  title: string;
  /** Whether this agent has anything to look at in this story. */
  applies(ctx: StoryContext): boolean;
  run(ctx: StoryContext, log: (line: string) => void): Promise<Evidence[]>;
  /** Milliseconds before the agent's remaining checks are recorded as not checked. */
  budgetMs: number;
}

export function evidence(e: Omit<Evidence, "artifacts"> & { artifacts?: Evidence["artifacts"] }): Evidence {
  return { artifacts: {}, ...e };
}

export function notChecked(agent: AgentName, signal: string, reason: string, postIds: string[] = []): Evidence {
  return evidence({
    id: `${agent}:${signal}`,
    agent,
    signal,
    value: null,
    direction: "neutral",
    strength: 0,
    status: "not_checked",
    reason,
    postIds,
  });
}
