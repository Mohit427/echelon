/**
 * The morning briefing: three plain sentences, ranked by risk and speed, filled
 * from the engine's real numbers with fixed templates. No language model
 * writes them. Given a moment of the simulated morning, it reads only what the
 * engine had seen by then (posts, platforms reached, the replayed verdict), so
 * the briefing can be replayed as the morning plays.
 */
import type { Platform, Post, VerdictLabel } from "../contracts";
import type { Journey } from "../lineage/journey";

export interface BriefingStory {
  id: string;
  claim: string;
  /** Every post's time, ascending. */
  postTimes: number[];
  /** When the story first reached each platform. */
  platformFirstT: Partial<Record<Platform, number>>;
  /** When each distinct version first appeared, ascending. */
  versionTimes: number[];
  /** True when its posts carry an image or video. */
  hasMedia: boolean;
  /** When the monitor spotted it (null: never became a story by itself). */
  spottedT: number | null;
  /** The judge's replayed verdict over time, ascending. */
  points: { t: number; misleading: number; label: VerdictLabel; abstained: boolean }[];
}

export interface BriefingSentence {
  storyId: string | null;
  label: VerdictLabel | null;
  text: string;
}

export interface Briefing {
  asOf: number;
  sentences: BriefingSentence[];
  /** Story ids by rank, most urgent first (stories that are spotted and decided). */
  ranking: string[];
  counts: { stories: number; campaigns: number; misleading: number; authentic: number; checking: number };
}

const PLATFORM: Record<Platform, string> = { chirp: "Chirp", relay: "Relay", reel: "Reel" };

/** How much harm a decided label implies; authentic and undecided carry none. */
const SEVERITY: Partial<Record<VerdictLabel, number>> = {
  coordinated_campaign: 1,
  synthetic_media: 0.9,
  manipulated_media: 0.85,
  missing_context: 0.7,
  false_claim: 0.8,
};

/** A short, quotable form of the claim: first sentence, no shouting prefix, at most ~80 characters. */
export function shortClaim(claim: string): string {
  let s = claim
    .replace(/^\s*(urgent|breaking|alert|live)[:!\s-]+/i, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "")
    .trim();
  s = (s.match(/^[^.!?।]+/)?.[0] ?? s).trim();
  if (s.length > 80) s = s.slice(0, 80).replace(/\s+\S*$/, "") + "…";
  return s;
}

const minutes = (ms: number) => Math.max(1, Math.round(ms / 60_000));

interface StoryNow {
  s: BriefingStory;
  posts: number;
  recent: number;
  platforms: { p: Platform; t: number }[];
  versions: number;
  label: VerdictLabel | null;
  misleading: number;
  decided: boolean;
}

function at(s: BriefingStory, now: number): StoryNow | null {
  if (s.spottedT === null || s.spottedT > now) return null;
  const posts = s.postTimes.filter((t) => t <= now).length;
  const recent = s.postTimes.filter((t) => t <= now && t > now - 30 * 60_000).length;
  const platforms = (Object.entries(s.platformFirstT) as [Platform, number][])
    .filter(([, t]) => t <= now)
    .sort((a, b) => a[1] - b[1])
    .map(([p, t]) => ({ p, t }));
  const versions = Math.max(1, s.versionTimes.filter((t) => t <= now).length);
  const point = [...s.points].reverse().find((x) => x.t <= now) ?? null;
  return {
    s,
    posts,
    recent,
    platforms,
    versions,
    label: point && !point.abstained ? point.label : null,
    misleading: point?.misleading ?? 0,
    decided: !!point && !point.abstained,
  };
}

function urgency(x: StoryNow): number {
  const sev = x.label ? (SEVERITY[x.label] ?? 0) : 0;
  // Speed: posts in the last half hour, per minute.
  return sev * x.misleading * (1 + x.recent / 30);
}

function sentenceFor(x: StoryNow, campaigns: number, busiest: boolean): string {
  const claim = `“${shortClaim(x.s.claim)}”`;
  const jump =
    x.platforms.length >= 2
      ? ` It jumped from ${PLATFORM[x.platforms[0].p]} to ${PLATFORM[x.platforms[1].p]} in ${minutes(x.platforms[1].t - x.platforms[0].t)} minutes.`
      : "";
  const versions = x.versions === 1 ? "1 version so far" : `${x.versions} versions so far`;
  switch (x.label) {
    case "coordinated_campaign":
      return campaigns > 1
        ? `${campaigns} coordinated campaigns are running. ${busiest ? "The most active in the last half hour" : "The most urgent"} is pushing ${claim}.${jump}`
        : `One coordinated campaign is pushing ${claim}.${jump}`;
    case "manipulated_media":
      return `An edited ${x.s.hasMedia ? "photo" : "post"} is behind ${claim}. ${versions}.`;
    case "synthetic_media":
      return `An AI-made image is behind ${claim}. ${versions}.`;
    case "missing_context":
      return `A real ${x.s.hasMedia ? "photo" : "notice"} is being shared out of context: ${claim}. ${versions}.`;
    default:
      return `${claim} is spreading (${x.posts} posts) and is still being checked.`;
  }
}

export function buildBriefing(stories: BriefingStory[], now: number): Briefing {
  const live = stories.map((s) => at(s, now)).filter((x): x is StoryNow => x !== null);
  const counts = {
    stories: live.length,
    campaigns: live.filter((x) => x.label === "coordinated_campaign").length,
    misleading: live.filter((x) => x.label && x.label !== "likely_authentic" && x.label !== "coordinated_campaign").length,
    authentic: live.filter((x) => x.label === "likely_authentic").length,
    checking: live.filter((x) => !x.decided).length,
  };
  const ranked = live
    .filter((x) => urgency(x) > 0)
    .sort((a, b) => urgency(b) - urgency(a) || b.posts - a.posts || a.s.id.localeCompare(b.s.id));

  const sentences: BriefingSentence[] = [];
  // Says what the ranking means: a campaign with few posts can lead because it is the one still growing.
  const busiest = (x: StoryNow) => x.recent > 0 && live.every((y) => y === x || y.label !== "coordinated_campaign" || y.recent < x.recent);
  const first = ranked[0];
  if (first) sentences.push({ storyId: first.s.id, label: first.label, text: sentenceFor(first, counts.campaigns, busiest(first)) });
  // The second sentence tells a different kind of story than the first, when there is one.
  const second = ranked.find((x) => x !== first && x.label !== first?.label) ?? ranked[1];
  if (second) sentences.push({ storyId: second.s.id, label: second.label, text: sentenceFor(second, counts.campaigns, busiest(second)) });
  if (!first) {
    // Nothing decided as misleading yet: name the fastest story still being checked.
    const growing = live.filter((x) => !x.decided).sort((a, b) => b.recent - a.recent || b.posts - a.posts)[0];
    if (growing) sentences.push({ storyId: growing.s.id, label: null, text: sentenceFor(growing, 0, false) });
  }

  const n = counts.stories;
  const summary =
    n === 0
      ? "No stories yet this morning. Echelon is reading the feed."
      : `${n} ${n === 1 ? "story" : "stories"} this morning. ${counts.campaigns} ${counts.campaigns === 1 ? "is" : "are"} pushed by networks, ${counts.authentic} ${counts.authentic === 1 ? "checks" : "check"} out${counts.checking ? `, ${counts.checking} not proven either way yet` : ""}.`;
  sentences.push({ storyId: null, label: null, text: summary });

  return { asOf: now, sentences, ranking: ranked.map((x) => x.s.id), counts };
}

/** Builds one story's briefing input from what the worker already holds: its posts, journey, spot time and replayed verdicts. */
export function briefingStory(
  id: string,
  claim: string,
  posts: Post[],
  journey: Journey,
  spottedT: number | null,
  points: BriefingStory["points"],
): BriefingStory {
  const postTimes = posts.map((p) => Date.parse(p.createdAt)).sort((a, b) => a - b);
  const platformFirstT: BriefingStory["platformFirstT"] = {};
  for (const p of posts) {
    const t = Date.parse(p.createdAt);
    if (platformFirstT[p.platform] === undefined || t < platformFirstT[p.platform]!) platformFirstT[p.platform] = t;
  }
  const firstOfVersion = new Map<string, number>();
  for (const s of journey.steps) firstOfVersion.set(s.versionId, Math.min(firstOfVersion.get(s.versionId) ?? Infinity, s.firstT));
  return {
    id,
    claim,
    postTimes,
    platformFirstT,
    versionTimes: [...firstOfVersion.values()].sort((a, b) => a - b),
    hasMedia: posts.some((p) => p.media.length > 0),
    spottedT,
    points: points.map(({ t, misleading, label, abstained }) => ({ t, misleading, label, abstained })),
  };
}
