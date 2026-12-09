/**
 * What happened when one new item entered the monitor, in the terms the Case
 * File animates: which story took it, which version it hangs off, how it
 * changed, whether the verdict passed down to it or its branch was re-checked,
 * and how each counter moved.
 *
 * It verifies nothing itself. The item goes through the worker's existing
 * upload path (fingerprints, meaning, clustering, then the five agents and the
 * judge); this reads that result against the story as it was before.
 */
import type { MutationLabel, Platform } from "../contracts";
import type { Journey } from "../lineage/journey";

export interface StoryCounters {
  posts: number;
  accounts: number;
  versions: number;
  platforms: Platform[];
}

export interface AbsorbInput {
  postId: string;
  storyId: string;
  /** "joined" an existing story, or "created" a new one. */
  kind: "joined" | "created";
  outcome: "inherited" | "reverified" | "verified";
  /** Content changes from its parent, when it joined as a new version. */
  change: MutationLabel[] | null;
  /** Match score against the story it joined (the clusterer's total). */
  score: number;
  /** The story before the item arrived (null when it started a new story). */
  before: StoryCounters | null;
  after: StoryCounters;
  /** The story's journey after the item arrived. */
  journey: Journey;
  /** Lineage parent of the new post, if it has one. */
  parentPostId: string | null;
}

export interface AbsorbResult {
  storyId: string;
  postId: string;
  /** joined: grew the story; born: started a new case file. */
  kind: "joined" | "born";
  /** The version (journey step) it hangs off, and that version's number in reading order. */
  parentStepId: string | null;
  parentVersion: number | null;
  /** The step that now holds the new post, and its version number. */
  stepId: string | null;
  version: number;
  /** True when it is a new version (its own step), false when it is another copy of an existing one. */
  newVersion: boolean;
  changes: MutationLabel[];
  verdict: "inherited" | "reverified" | "verified";
  score: number;
  deltas: { posts: number; accounts: number; versions: number; platforms: Platform[] };
}

/** Version numbers follow the order versions first appeared. */
function versionNumbers(j: Journey): Map<string, number> {
  const firsts = new Map<string, number>();
  for (const s of j.steps) {
    const t = firsts.get(s.versionId);
    if (t === undefined || s.firstT < t) firsts.set(s.versionId, s.firstT);
  }
  const ordered = [...firsts.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  return new Map(ordered.map(([v], i) => [v, i + 1]));
}

export function absorb(r: AbsorbInput): AbsorbResult {
  const nums = versionNumbers(r.journey);
  const step = r.journey.steps.find((s) => s.postIds.includes(r.postId)) ?? null;
  const parentStep = r.parentPostId ? (r.journey.steps.find((s) => s.postIds.includes(r.parentPostId!)) ?? null) : null;
  const before = r.before ?? { posts: 0, accounts: 0, versions: 0, platforms: [] };
  return {
    storyId: r.storyId,
    postId: r.postId,
    kind: r.kind === "joined" ? "joined" : "born",
    parentStepId: parentStep?.id ?? null,
    parentVersion: parentStep ? (nums.get(parentStep.versionId) ?? null) : null,
    stepId: step?.id ?? null,
    version: step ? (nums.get(step.versionId) ?? 1) : 1,
    newVersion: !!step && step.versionId === r.postId,
    changes: r.change ?? [],
    verdict: r.outcome,
    score: r.score,
    deltas: {
      posts: r.after.posts - before.posts,
      accounts: r.after.accounts - before.accounts,
      versions: r.after.versions - before.versions,
      platforms: r.after.platforms.filter((p) => !before.platforms.includes(p)),
    },
  };
}
