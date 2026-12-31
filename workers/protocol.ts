/** Shapes that cross the worker boundary. Plain, structured-cloneable data only. */
import type { PictureKind } from "@/engine/attack/lies";
import type { AttackPlan, AttackResult } from "@/engine/attack/run";
import type { CityCheck, CityIndex, CitySources } from "@/engine/city/run";
import type { Account, Lang, Lineage, MutationLabel, Platform, Post, VerdictLabel } from "@/engine/contracts";
import type { RouterEvent, VerificationResult } from "@/engine/router/router";
import type { Journey } from "@/engine/lineage/journey";
import type { Briefing, ForwarderPath, MatchResult, MutationOutcome, WatchedRelation } from "@/engine/hooks";
import type { CoverageCounts, CoverageSummary, Flag } from "@/engine/watch/loop";

export interface LoadProgress {
  /** 0..1, computed from bytes actually received and work actually done. */
  progress: number;
  line: string;
}

/** One story in the War Room's list. */
export interface StorySummary {
  id: string;
  /** What the story is headlined with: its first post, or the version that misleads when the first post was true (engine/hooks/headline.ts). */
  claim: string;
  claimLang: Lang;
  /** The post the headline comes from. */
  claimPostId: string;
  /** The true first post, when the headline is a later version. */
  origin: { text: string; lang: Lang } | null;
  posts: number;
  accounts: number;
  /** Platforms in the order the story reached them. */
  platforms: Platform[];
  langs: Lang[];
  firstT: number;
  lastT: number;
  /** Distinct versions of the story (1 = never changed). */
  versions: number;
  hasMedia: boolean;
  verdict: VerdictBrief | null;
  /** Holds at least one of your uploads. */
  hasUpload: boolean;
  /** Born from an upload rather than from the morning feed. */
  fromUpload: boolean;
}

export interface VerdictBrief {
  label: VerdictLabel;
  probability: number;
  abstained: boolean;
}

export interface Analysis {
  simStart: number;
  simEnd: number;
  totalPosts: number;
  stories: StorySummary[];
  /** Small clusters of everyday chatter: no named place or organisation. */
  chatter: { clusters: number; posts: number };
  /** Posts that never joined anything. */
  unclustered: number;
  accounts: Account[];
  /** Media srcs that are labelled placeholders (pending real assets). */
  placeholderSrcs: string[];
  model: string;
  /** How the boot-time verification went. */
  verification: { stories: number; ms: number; factChecks: number; archive: number };
  /** The known-photo archive and fact-check desk, for showing what evidence points at. */
  archive: { id: string; src: string; year: number; outlet: string; caption: string }[];
  factChecks: { id: string; lang: Lang; claim: string; rating: "false" | "misleading" | "true"; summary: string; outlet: string; published: string }[];
}

export interface StoryDetail {
  id: string;
  journey: Journey;
  posts: Post[];
  lineage: Lineage;
}

/** The story replayed: what the judge would have said with the posts that existed at each moment. */
export interface StoryTimeline {
  /** When the story's cluster first became active: Echelon had spotted it. */
  spottedT: number | null;
  /** First moment the judge reached a decided verdict other than likely authentic. */
  flaggedT: number | null;
  flaggedLabel: VerdictLabel | null;
  points: { t: number; posts: number; misleading: number; label: VerdictLabel; abstained: boolean }[];
  stepMs: number;
}

/** One run of the agents over a story, with every event it emitted, for the theatre. */
export interface VerificationRecord {
  storyId: string;
  result: VerificationResult;
  events: RouterEvent[];
  /** Wall-clock time of the run. */
  ranAt: number;
  /** Why this run happened. */
  cause: "boot" | "upload_branch" | "upload_new" | "upload_batch";
  /** Set when only one new version was checked, not the whole story. */
  branchPostId?: string;
  /** Set when an upload joined without changing anything, so the verdict carried over. */
  inheritedBy?: string[];
}

export interface UploadInput {
  id: string;
  text: string;
  platform: Platform;
  /** ISO time the upload was made (kept stable across reloads). */
  createdAt: string;
  image?: { blob: Blob; name: string; type: string; size: number; src: string };
  /** A video arrives as keyframes (one a second) plus its transcript, both made in the browser. */
  video?: { frames: Blob[]; name: string; size: number; duration: number; src: string; transcript: string | null; transcriptNote: string | null };
  /** Cached from an earlier session so a reload does not need the model again. */
  embedding?: Float32Array | null;
}

export type UploadStage =
  | { stage: "fingerprint"; line: string }
  | { stage: "model"; line: string; progress: number }
  | { stage: "embed"; line: string }
  | { stage: "cluster"; line: string }
  | { stage: "verify"; line: string }
  | { stage: "agent"; event: RouterEvent };

export interface UploadResult {
  post: Post;
  embedding: Float32Array | null;
  /** Why the meaning match did not run, when it did not. */
  embedNote: string | null;
  storyId: string;
  kind: "joined" | "created";
  score: number;
  parts: { embedding: number; fingerprint: number; entity: number };
  /** Best story it did not join, when it started a new one. */
  closest: { storyId: string; claim: string; score: number } | null;
  joinThreshold: number;
  outcome: "inherited" | "reverified" | "verified";
  /** For a joined upload: how it relates to its parent post. */
  change: MutationLabel[] | null;
  story: StorySummary;
  verification: VerificationRecord;
}

/** Many posts at once, with their own accounts and times (parsed in the browser by lib/batch.ts). */
export interface BatchInput {
  id: string;
  rows: {
    text: string;
    account: string;
    t: number;
    platform: Platform;
    accountCreated: number | null;
    followers: number | null;
    verified: boolean;
    relation: "none" | "repost" | "forward" | "quote";
  }[];
  /** Cached from an earlier session, row for row, so a reload does not need the model again. */
  embeddings?: (number[] | null)[];
}

export interface BatchResult {
  posts: Post[];
  /** Accounts made from the batch's handles (only those with a creation date carry an age). */
  accounts: Account[];
  embeddings: (Float32Array | null)[];
  /** Rows whose meaning could not be read, so they matched by fingerprints and names only. */
  noMeaning: number;
  /** Every story the batch touched, largest share of the batch first. */
  stories: { storyId: string; count: number; created: boolean; story: StorySummary; verification: VerificationRecord }[];
}

export interface EngineApi {
  analyse(onProgress: (p: LoadProgress) => void): Promise<Analysis>;
  story(id: string): StoryDetail | null;
  verification(id: string): VerificationRecord | null;
  timeline(id: string): Promise<StoryTimeline | null>;
  upload(input: UploadInput, onStage: (s: UploadStage) => void): Promise<UploadResult>;
  uploadBatch(input: BatchInput, onStage: (s: UploadStage) => void): Promise<BatchResult>;
  /** Is this text one of the watched stories? Reads the engine and joins nothing. The meaning model is downloaded only when asked for. */
  lookup(text: string, useModel?: boolean): Promise<WatchedAnswer | null>;
  // Feature-tab layers (read-only over the engine; added for the four tabs).
  match(storyId: string, input: MatchInput): Promise<MatchReply | null>;
  briefing(now: number): Promise<Briefing | null>;
  forwarder(storyId: string, groupIds: string[]): Promise<ForwarderPath | null>;
  hindiVersion(storyId: string): MutationOutcome | null;
  pulse(t: number): Pulse | null;
  /** What the watch loop has read and checked so far. */
  coverage(): CoverageView | null;
  /** City mode: the seed morning as an arriving feed, and which version each story post carries. */
  cityFeed(): CityFeed | null;
  /** Run the agents on one version with only what existed at `at`. */
  cityCheck(versionId: string, at: number): Promise<CityCheck | null>;
  /** Attack the city: run the agents and the judge on a lie the person wrote. Joins nothing. */
  attack(input: AttackInput): Promise<AttackResult>;
}

export interface AttackInput extends AttackPlan {
  pic: "none" | PictureKind;
}

export interface CityFeed {
  /** Every seed post, oldest first. */
  posts: Post[];
  index: CityIndex;
  sources: CitySources;
  simStart: number;
  simEnd: number;
}

/** The watch loop's coverage, for the War Room. Every number is counted, none estimated. */
export interface CoverageView {
  /** What is being watched, in words. */
  source: string;
  /** Feed time read per step of the replay clock. */
  stepMinutes: number;
  reads: number;
  counts: CoverageCounts;
  summary: CoverageSummary;
  /** Time to flag is measured per story by replaying its checks; this says how many are done. */
  flagProgress: { measured: number; total: number };
  flags: (Flag & { claim: string })[];
  /** Posts the person dropped in (single uploads and batch rows), checked as they arrived. */
  drops: number;
  /** False when the feed has no report times, so "flagged before first report" cannot be measured. */
  hasReportTimes: boolean;
}

/** What the monitor had seen by one moment of the simulated morning. */
export interface Pulse {
  t: number;
  posts: number;
  stories: number;
}

/** Content to score against one story, without adding it to anything. */
export interface MatchInput {
  text: string;
  image?: Blob;
  platform?: Platform;
  /** Run the meaning model for text the feed has never seen (downloads it once, about 110 MB). */
  useModel?: boolean;
}

export type MatchReply = MatchResult & {
  parentText: string | null;
  parentPlatform: Platform | null;
  /** The words in the text that deny the post it matched, when it does. */
  disputes: string | null;
};

/** What the watched stories say about a text someone pasted. */
export interface WatchedAnswer {
  /** How many stories it was compared with. */
  compared: number;
  /** How its meaning was read. "none": only wording and names were compared. */
  meaning: "exact" | "borrowed" | "model" | "none";
  match: {
    storyId: string;
    claim: string;
    claimLang: Lang;
    verdict: VerdictBrief | null;
    relation: WatchedRelation;
    /** The words that made it a denial or a question. */
    cue: string | null;
    /** The watched post it matched. */
    matchedText: string;
    origin: StorySummary["origin"];
  } | null;
  /** With no match: watched stories that name the same places, when the meaning was not compared. At most three. */
  near: { storyId: string; claim: string; claimLang: Lang }[];
}
export type { Briefing, BriefingSentence, ForwarderPath, ForwarderHop, MatchResult, MutationOutcome } from "@/engine/hooks";
