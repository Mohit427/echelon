/**
 * Coordination signals for one story: does it look like many accounts acting
 * together, or like people independently sharing something?
 */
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

export function coordinationSignals(posts: EnginePost[], accounts: Map<string, Account>, simStart: number): CoordinationSignal[] {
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

  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return [
    {
      name: "burst_synchrony",
      label: "Synchronised bursts",
      value: burst,
      detail: `${pct(burst)} of original posts landed within 3 minutes of two or more other accounts`,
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
      value: hop,
      detail: firstOn.size > 1 ? `reached all ${firstOn.size} apps within ${Math.round(spanMin)} minutes` : "stayed on one app",
    },
    { name: "posting_time_entropy", label: "Posting-time regularity", value: null, detail: "not computed in this build" },
    { name: "co_sharing_communities", label: "Co-sharing communities", value: null, detail: "not computed in this build" },
  ];
}
