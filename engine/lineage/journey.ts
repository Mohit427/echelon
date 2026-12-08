/**
 * A story's journey: the lineage tree folded into a few readable steps.
 *
 * Every post belongs to a *version* of the story: it starts at patient zero, and a
 * new version begins whenever a post changes the content (crop, recaption,
 * translation, date edit, overlay). Plain copies and re-encodes stay in their
 * parent's version. Each step is one version on one platform, so a journey shows
 * where a story began, where it jumped platforms, and where it was changed.
 */
import type { Lang, Lineage, MutationLabel, Platform, Post } from "../contracts";

export const CONTENT_CHANGES: MutationLabel[] = ["crop", "recaption", "translation", "date_edit", "overlay"];

export type StepVia =
  | { kind: "origin" }
  | { kind: "jump"; from: Platform }
  | { kind: "change"; labels: MutationLabel[] };

export interface JourneyStep {
  id: string;
  /** Post that introduced this version of the story. */
  versionId: string;
  platform: Platform;
  /** Earliest post of the step, shown as its face. */
  firstPostId: string;
  /** All posts in the step, oldest first. */
  postIds: string[];
  accounts: number;
  langs: Lang[];
  firstT: number;
  lastT: number;
  parent: string | null;
  via: StepVia;
  depth: number;
}

export interface Journey {
  rootPostId: string;
  steps: JourneyStep[];
  firstT: number;
  lastT: number;
  posts: number;
  accounts: number;
  versions: number;
  /** First time each platform saw the story, in order. */
  platformFirst: { platform: Platform; t: number }[];
  langs: Lang[];
  /** Cumulative posts per platform at regular intervals, for the spread chart. */
  series: { t: number; chirp: number; relay: number; reel: number }[];
}

export function buildJourney(lineage: Lineage, posts: Post[], bucketMs = 5 * 60_000): Journey {
  const byId = new Map(posts.map((p) => [p.id, p]));
  const tOf = (id: string) => Date.parse(byId.get(id)!.createdAt);
  const parentOf = new Map<string, { parentId: string; labels: MutationLabel[] }>();
  for (const e of lineage.edges) parentOf.set(e.childId, { parentId: e.parentId, labels: e.labels });

  const ordered = posts.slice().sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));

  // Version of each post: inherited from the parent unless the edge changed the content.
  const versionOf = new Map<string, string>();
  for (const p of ordered) {
    const edge = parentOf.get(p.id);
    if (!edge || !versionOf.has(edge.parentId)) versionOf.set(p.id, p.id);
    else if (edge.labels.some((l) => CONTENT_CHANGES.includes(l))) versionOf.set(p.id, p.id);
    else versionOf.set(p.id, versionOf.get(edge.parentId)!);
  }

  const stepKey = (id: string) => `${versionOf.get(id)}:${byId.get(id)!.platform}`;
  const steps = new Map<string, JourneyStep>();
  for (const p of ordered) {
    const key = stepKey(p.id);
    const t = Date.parse(p.createdAt);
    let s = steps.get(key);
    if (!s) {
      s = {
        id: key,
        versionId: versionOf.get(p.id)!,
        platform: p.platform,
        firstPostId: p.id,
        postIds: [],
        accounts: 0,
        langs: [],
        firstT: t,
        lastT: t,
        parent: null,
        via: { kind: "origin" },
        depth: 0,
      };
      steps.set(key, s);
    }
    s.postIds.push(p.id);
    s.lastT = t;
    if (!s.langs.includes(p.lang)) s.langs.push(p.lang);
  }

  // A step hangs off the step holding its first post's parent.
  for (const s of steps.values()) {
    s.accounts = new Set(s.postIds.map((id) => byId.get(id)!.authorId)).size;
    const edge = parentOf.get(s.firstPostId);
    if (!edge || !byId.has(edge.parentId)) continue;
    const parentStep = steps.get(stepKey(edge.parentId))!;
    if (parentStep.id === s.id) continue;
    s.parent = parentStep.id;
    s.via =
      s.versionId === s.firstPostId
        ? { kind: "change", labels: edge.labels.filter((l) => CONTENT_CHANGES.includes(l)) }
        : { kind: "jump", from: parentStep.platform };
  }

  // Depth by walking parents (steps are created in time order, parents first).
  const list = [...steps.values()];
  for (const s of list) s.depth = s.parent ? steps.get(s.parent)!.depth + 1 : 0;

  const firstT = tOf(ordered[0].id);
  const lastT = tOf(ordered[ordered.length - 1].id);
  const platformFirst: Journey["platformFirst"] = [];
  for (const p of ordered)
    if (!platformFirst.some((x) => x.platform === p.platform)) platformFirst.push({ platform: p.platform, t: Date.parse(p.createdAt) });

  const series: Journey["series"] = [];
  const counts = { chirp: 0, relay: 0, reel: 0 };
  let i = 0;
  for (let t = firstT; ; t = Math.min(t + bucketMs, lastT)) {
    while (i < ordered.length && Date.parse(ordered[i].createdAt) <= t) counts[ordered[i++].platform]++;
    series.push({ t, ...counts });
    if (t >= lastT) break;
  }

  return {
    rootPostId: lineage.rootId,
    steps: list,
    firstT,
    lastT,
    posts: ordered.length,
    accounts: new Set(ordered.map((p) => p.authorId)).size,
    versions: new Set(versionOf.values()).size,
    platformFirst,
    langs: [...new Set(ordered.map((p) => p.lang))],
    series,
  };
}
