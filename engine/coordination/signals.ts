/**
 * Coordination signals for one story: does it look like many accounts acting
 * together, or like people independently sharing something?
 */
import Graph from "graphology";
import louvain from "graphology-communities-louvain";
import type { Account } from "../contracts";
import { hamming64 } from "../fingerprint/hamming";
import type { EnginePost } from "../narratives/features";

export interface CoordinationSignal {
  name: "burst_synchrony" | "account_age_cluster" | "templated_text" | "hop_speed" | "posting_time_entropy" | "co_sharing_communities";
  label: string;
  /** 0..1, higher means more coordinated. null when the signal was not computed. */
  value: number | null;
  detail: string;
}

const MIN = 60_000;
const DAY = 86_400_000;

/** Posts written rather than passed on: reposts and forwards copy text by design. */
const originals = (posts: EnginePost[]) => posts.filter((p) => p.post.relation === "none" || p.post.relation === "quote");

export function coordinationSignals(
  posts: EnginePost[],
  accounts: Map<string, Account>,
  simStart: number,
): { signals: CoordinationSignal[]; suspects: string[]; repeatGroup: number } {
  const orig = originals(posts);
  const sorted = posts.slice().sort((a, b) => a.t - b.t);

  // Burst synchrony: originals with at least two others, by other accounts, within 3 minutes.
  const WINDOW = 3 * MIN;
  let inBurst = 0;
  for (const p of orig) {
    const others = new Set(orig.filter((q) => q !== p && q.post.authorId !== p.post.authorId && Math.abs(q.t - p.t) <= WINDOW).map((q) => q.post.authorId));
    if (others.size >= 2) inBurst++;
  }
  const burst = orig.length >= 3 ? inBurst / orig.length : 0;

  // Account age: the largest share of authors created within one 7-day window, among young accounts.
  const authors = [...new Set(posts.map((p) => p.post.authorId))].map((id) => accounts.get(id)).filter((a): a is Account => Boolean(a));
  const created = authors.map((a) => Date.parse(a.createdAt)).sort((a, b) => a - b);
  let bestWeek = 0;
  for (let i = 0, j = 0; i < created.length; i++) {
    while (created[i] - created[j] > 7 * DAY) j++;
    if (simStart - created[i] < 90 * DAY) bestWeek = Math.max(bestWeek, i - j + 1);
  }
  const ageCluster = authors.length ? bestWeek / authors.length : 0;

  // Templated text: originals nearly identical to an original from another account.
  let templated = 0;
  for (const p of orig)
    if (orig.some((q) => q !== p && q.post.authorId !== p.post.authorId && q.post.lang === p.post.lang && hamming64(q.f.simhash, p.f.simhash) <= 10)) templated++;
  const template = orig.length >= 3 ? templated / orig.length : 0;

  // Hop speed: how fast the story reached its last platform.
  const firstOn = new Map<string, number>();
  for (const p of sorted) if (!firstOn.has(p.post.platform)) firstOn.set(p.post.platform, p.t);
  const spanMin = firstOn.size > 1 ? (Math.max(...firstOn.values()) - sorted[0].t) / MIN : Infinity;
  const hop = firstOn.size > 1 ? Math.exp(-spanMin / 15) : 0;

  // Posting-time regularity: how concentrated posting is in time (5-minute bins).
  const BIN = 5 * MIN;
  const span = sorted.length ? sorted[sorted.length - 1].t - sorted[0].t : 0;
  const bins = Math.max(1, Math.ceil(span / BIN));
  let regular: number | null = null;
  if (sorted.length >= 8 && bins >= 4) {
    const counts = new Array(bins).fill(0);
    for (const p of sorted) counts[Math.min(bins - 1, Math.floor((p.t - sorted[0].t) / BIN))]++;
    let h = 0;
    for (const c of counts) if (c) h -= (c / sorted.length) * Math.log(c / sorted.length);
    regular = 1 - h / Math.log(Math.min(bins, sorted.length));
  }

  // Co-sharing communities: accounts that post near-identical text within minutes of each other, repeatedly.
  const g = new Graph({ type: "undirected" });
  for (let i = 0; i < sorted.length; i++)
    for (let j = i + 1; j < sorted.length && sorted[j].t - sorted[i].t <= WINDOW; j++) {
      const a = sorted[i];
      const b = sorted[j];
      if (a.post.authorId === b.post.authorId || a.post.lang !== b.post.lang || hamming64(a.f.simhash, b.f.simhash) > 10) continue;
      for (const id of [a.post.authorId, b.post.authorId]) if (!g.hasNode(id)) g.addNode(id);
      if (g.hasEdge(a.post.authorId, b.post.authorId)) g.updateEdgeAttribute(a.post.authorId, b.post.authorId, "weight", (w: number) => w + 1);
      else g.addEdge(a.post.authorId, b.post.authorId, { weight: 1 });
    }
  // Accounts that posted the same words together at least twice: one shared moment is not a habit.
  const repeaters = new Set<string>();
  g.forEachEdge((_e, attr, a, b) => {
    if ((attr.weight as number) >= 2) repeaters.add(a).add(b);
  });
  const communityOf: Record<string, number> = g.order ? louvain(g, { getEdgeWeight: "weight", rng: seeded(7) }) : {};
  const groups = new Map<number, string[]>();
  for (const [acct, c] of Object.entries(communityOf)) groups.set(c, [...(groups.get(c) ?? []), acct]);
  // A community counts when it is large and its members are tied by repeated co-posting.
  const strong = [...groups.values()].filter((m) => {
    if (m.length < 4) return false;
    let w = 0;
    g.forEachEdge((_e, attr, s1, t1) => {
      if (m.includes(s1) && m.includes(t1)) w += attr.weight as number;
    });
    return w / m.length >= 2;
  });
  const inStrong = new Set(strong.flat());
  const coShare = authors.length ? inStrong.size / authors.length : 0;

  // Suspected coordinated accounts: in a co-posting group, or a young account inside a burst.
  // A feed that gave no times: the order is known, the timing is not, so nothing is read from it.
  const untimed = sorted.some((p) => p.post.timeFromOrder);
  const suspects = new Set(untimed ? [] : inStrong);
  for (const p of orig) {
    const a = accounts.get(p.post.authorId);
    const young = a && simStart - Date.parse(a.createdAt) < 90 * DAY;
    const inBurst = orig.some((q) => q !== p && q.post.authorId !== p.post.authorId && Math.abs(q.t - p.t) <= WINDOW);
    if (young && inBurst && !untimed) suspects.add(p.post.authorId);
  }

  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const NO_TIME = "not measured: the feed gave no times for some of these posts, only their order";
  const signals: CoordinationSignal[] = [
    {
      name: "burst_synchrony",
      label: "Synchronised bursts",
      value: untimed ? null : burst,
      detail: untimed ? NO_TIME : `${pct(burst)} of original posts landed within 3 minutes of two or more other accounts`,
    },
    {
      name: "account_age_cluster",
      label: "Accounts created together",
      value: ageCluster,
      detail: `${bestWeek} of ${authors.length} accounts were created within the same week, in the last 90 days`,
    },
    {
      name: "templated_text",
      label: "Templated wording",
      value: template,
      detail: `${pct(template)} of original posts are near-copies of another account's wording`,
    },
    {
      name: "hop_speed",
      label: "Cross-app hop speed",
      value: untimed ? null : hop,
      detail: untimed ? NO_TIME : firstOn.size > 1 ? `reached all ${firstOn.size} apps within ${Math.round(spanMin)} minutes` : "stayed on one app",
    },
    {
      name: "posting_time_entropy",
      label: "Posting-time regularity",
      value: untimed ? null : regular,
      detail: untimed ? NO_TIME : regular === null ? "too few posts or too short a span to measure" : `posting is ${pct(regular)} more concentrated in time than an even spread`,
    },
    {
      name: "co_sharing_communities",
      label: "Co-sharing communities",
      value: untimed ? null : coShare,
      detail: untimed ? NO_TIME : `${inStrong.size} of ${authors.length} accounts sit in ${strong.length === 1 ? "a group" : `${strong.length} groups`} posting the same wording within minutes of each other`,
    },
  ];
  return { signals, suspects: [...suspects], repeatGroup: untimed ? 0 : repeaters.size };
}

/** Small deterministic RNG so community detection gives the same answer every run. */
function seeded(seed: number) {
  let x = seed >>> 0;
  return () => {
    x = (x * 1664525 + 1013904223) >>> 0;
    return x / 4294967296;
  };
}
