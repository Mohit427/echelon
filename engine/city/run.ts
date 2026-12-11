/**
 * The City run. The simulated feed arrives post by post; each new version of a story is queued for
 * the agents and judged with only what existed at that moment, against the city's own official
 * accounts. The agents get no prewritten fact-checks here, so nothing like an answer key can reach
 * a verdict, and a genuine first post is not marked fake because someone later edited it.
 */
import { callOf, type Call } from "../contracts/call";
import type { Account, Lineage, MutationLabel } from "../contracts";
import type { StoryContext } from "../agents/types";
import { buildJourney } from "../lineage/journey";
import { buildLineage } from "../lineage/tree";
import type { EnginePost } from "../narratives/features";
import { verifyStory, type RouterEvent, type VerificationResult } from "../router/router";

/** A story is looked at once this many posts carry it: one post alone is not yet a story. */
export const SPOT_POSTS = 3;
/** A version that keeps spreading is checked a second time when this many posts carry it. */
export const RECHECK_POSTS = 8;

export interface CityVersionRef {
  id: string;
  storyId: string;
  /** When the version first appeared. */
  t: number;
  /** When it reaches the agents' queue. */
  due: number;
  /** When it has spread enough to be worth a second look; null if it never does. */
  again: number | null;
  /** What changed from the version it grew out of; empty for the first. */
  changes: MutationLabel[];
  /** The version it grew out of. */
  from: string | null;
}

export interface CityStory {
  id: string;
  claim: string;
  /** Posts in time order. */
  postIds: string[];
  versions: CityVersionRef[];
}

export interface CityIndex {
  stories: CityStory[];
  /** Which version each story post carries; posts missing here are everyday chatter. */
  versionOf: Record<string, string>;
}

export interface CityCheck {
  versionId: string;
  call: Call;
  /** Posts carrying this version when it was checked. */
  seen: number;
  /** How old the oldest account is that a reader would have to trust. */
  result: VerificationResult;
  events: RouterEvent[];
  /** Set when the same claim in another language carries an earlier check over. */
  inheritedFrom: string | null;
}

export type CityBase = Omit<StoryContext, "posts" | "journey" | "factChecks" | "officials" | "storyId">;

export function indexStory(storyId: string, story: EnginePost[]): { story: CityStory; versionOf: Record<string, string> } {
  const posts = story.slice().sort((a, b) => a.t - b.t);
  const lineage: Lineage = buildLineage(posts) ?? { rootId: posts[0].post.id, edges: [] };
  const journey = buildJourney(lineage, posts.map((p) => p.post));
  const byId = new Map(posts.map((p) => [p.post.id, p]));
  const parentOf = new Map(lineage.edges.map((e) => [e.childId, e]));
  const versionOf: Record<string, string> = {};
  for (const s of journey.steps) for (const id of s.postIds) versionOf[id] = s.versionId;

  const spotted = posts[Math.min(SPOT_POSTS, posts.length) - 1].t;
  const ids = [...new Set(journey.steps.map((s) => s.versionId))].sort((a, b) => byId.get(a)!.t - byId.get(b)!.t);
  const versions = ids.map((id): CityVersionRef => {
    const t = byId.get(id)!.t;
    const edge = parentOf.get(id);
    const carriers = posts.filter((p) => versionOf[p.post.id] === id);
    const due = Math.max(t, spotted);
    const again = carriers.length >= RECHECK_POSTS ? carriers[RECHECK_POSTS - 1].t : null;
    return {
      id,
      storyId,
      t,
      due,
      again: again !== null && again > due ? again : null,
      changes: edge?.labels.filter((l) => l !== "copy" && l !== "reencode") ?? [],
      from: edge ? versionOf[edge.parentId] : null,
    };
  });
  const claim = posts[0].post.text;
  return { story: { id: storyId, claim, postIds: posts.map((p) => p.post.id), versions }, versionOf };
}

export interface CheckInput {
  version: CityVersionRef;
  /** The story's posts, and which version each carries. */
  story: EnginePost[];
  versionOf: Record<string, string>;
  /** Posts by verified accounts, from the whole feed. */
  officials: EnginePost[];
  /** The moment of the check: nothing later is read. */
  at: number;
  /** An earlier check of the version this one grew out of. */
  parent?: CityCheck | null;
}

export async function checkVersion({ version, story, versionOf, officials, at, parent }: CheckInput, base: CityBase): Promise<CityCheck> {
  const seen = story.filter((p) => versionOf[p.post.id] === version.id && p.t <= at).sort((a, b) => a.t - b.t);
  if (parent && version.changes.length === 1 && version.changes[0] === "translation") {
    return { ...parent, versionId: version.id, seen: seen.length, inheritedFrom: parent.versionId };
  }
  const first = story.find((p) => p.post.id === version.id)!;
  const before = version.from ? story.find((p) => p.post.id === version.from) : undefined;
  const pair = before ? [before, first] : [first];
  const journey = buildJourney(buildLineage(pair) ?? { rootId: pair[0].post.id, edges: [] }, pair.map((p) => p.post));
  const events: RouterEvent[] = [];
  const result = await verifyStory(
    {
      ...base,
      storyId: version.storyId,
      posts: seen,
      journey,
      factChecks: [],
      officials: () =>
        officials
          .filter((o) => o.t <= at)
          .map((o) => ({ postId: o.post.id, handle: base.accounts.get(o.post.authorId)!.handle, text: o.post.text, embedding: o.f.embedding })),
    },
    (e) => events.push(e),
  );
  return { versionId: version.id, call: callOf(result.verdict.label, result.verdict.abstained), seen: seen.length, result, events, inheritedFrom: null };
}

export interface CitySources {
  official: { handle: string; name: string; bio: string; years: number }[];
  accounts: number;
  /** Accounts opened in the last 90 days. */
  recent: number;
}

export function citySources(accounts: Iterable<Account>, now: number): CitySources {
  const all = [...accounts];
  const age = (a: Account) => now - Date.parse(a.createdAt);
  return {
    official: all
      .filter((a) => a.verified)
      .sort((a, b) => age(b) - age(a))
      .map((a) => ({ handle: a.handle, name: a.displayName, bio: a.bio, years: Math.floor(age(a) / (365 * 86_400_000)) })),
    accounts: all.length,
    recent: all.filter((a) => age(a) < 90 * 86_400_000).length,
  };
}
