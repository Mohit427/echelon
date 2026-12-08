/** Shapes that cross the worker boundary. Plain, structured-cloneable data only. */
import type { Account, Lang, Platform, Post } from "@/engine/contracts";
import type { Journey } from "@/engine/lineage/journey";

export interface LoadProgress {
  /** 0..1, computed from bytes actually received and work actually done. */
  progress: number;
  line: string;
}

/** One story in the War Room's list. */
export interface StorySummary {
  id: string;
  claim: string;
  claimLang: Lang;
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
}

export interface StoryDetail {
  id: string;
  journey: Journey;
  posts: Post[];
}

export interface EngineApi {
  analyse(onProgress: (p: LoadProgress) => void): Promise<Analysis>;
  story(id: string): StoryDetail | null;
}
