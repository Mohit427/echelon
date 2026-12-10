import type { Lang, Platform } from "../contracts";
import { hamming64, hashSimilarity } from "../fingerprint/hamming";
import { cosine, type EnginePost } from "./features";

export interface ClusterConfig {
  wEmbedding: number;
  wFingerprint: number;
  wEntity: number;
  /** Cosine at or below this counts as 0 similarity (e5 has a high baseline). */
  cosFloor: number;
  /** Cosine at or above this counts as 1. */
  cosCeil: number;
  /** Minimum score to join an existing narrative. */
  joinThreshold: number;
  /** A fingerprint match this strong joins regardless of the blended score. */
  fingerprintOverride: number;
  /** Members needed for a candidate to become an active narrative. */
  minActive: number;
  /** Centroid similarity (scaled) at which two active narratives merge. */
  mergeThreshold: number;
  /** Run the merge pass every N ingested posts. */
  mergeEvery: number;
  /** How many recent members to compare fingerprints against. */
  fingerprintWindow: number;
  /**
   * Shared names add to a match only when the post names the story's main subject (its most
   * mentioned name). Without it, a post about something else on the same road, or by the same
   * authority, rode a single shared name into an unrelated story. 0 turns the rule off.
   */
  anchorMinMembers: number;
}

/**
 * Tuned by scripts/tune-clustering.ts (192-config grid) against seed 20271's
 * ground truth. The seed is templated, so its score is an upper bound.
 */
export const DEFAULT_CLUSTER_CONFIG: ClusterConfig = {
  wEmbedding: 0.5,
  wFingerprint: 0.3,
  wEntity: 0.2,
  cosFloor: 0.83,
  cosCeil: 0.95,
  joinThreshold: 0.35,
  fingerprintOverride: 0.9,
  minActive: 3,
  mergeThreshold: 0.85,
  mergeEvery: 50,
  fingerprintWindow: 80,
  anchorMinMembers: 3,
};

/**
 * For feeds read with names learned from the words (engine/narratives/autonames.ts): a city's
 * own place and agency names turn up in many unrelated stories, so a shared name counts for
 * less and meaning for more. Tuned on the dev feed (scripts/tune-cluster.ts), checked on validation.
 */
export const FEED_CLUSTER_CONFIG: ClusterConfig = {
  ...DEFAULT_CLUSTER_CONFIG,
  wEmbedding: 0.6,
  wEntity: 0.1,
  cosFloor: 0.85,
  joinThreshold: 0.4,
};

export interface NarrativeState {
  id: string;
  status: "candidate" | "active" | "merged";
  mergedInto: string | null;
  members: EnginePost[];
  /** Unnormalised sum of member embeddings. */
  sum: Float32Array;
  entityCounts: Map<string, number>;
  platforms: Set<Platform>;
  languages: Set<Lang>;
  firstSeen: number;
  lastSeen: number;
}

export interface Assignment {
  postId: string;
  narrativeId: string;
  score: number;
  /** "joined" an existing narrative, or "created" a new candidate. */
  kind: "joined" | "created";
  /** Set when this post promoted a candidate to active. */
  promoted: boolean;
  parts: { embedding: number; fingerprint: number; entity: number };
}

export interface MergeEvent {
  from: string;
  into: string;
  similarity: number;
}

export function centroidCosine(n: NarrativeState, v: Float32Array): number {
  let dot = 0;
  let norm = 0;
  for (let i = 0; i < v.length; i++) {
    dot += n.sum[i] * v[i];
    norm += n.sum[i] * n.sum[i];
  }
  return norm > 0 ? dot / Math.sqrt(norm) : 0;
}

/** Online narrative clustering: assign, promote, and periodically merge. Stable ids. */
export class NarrativeClusterer {
  readonly narratives = new Map<string, NarrativeState>();
  private postToNarrative = new Map<string, string>();
  private nextId = 1;
  private sinceMerge = 0;

  constructor(readonly cfg: ClusterConfig = DEFAULT_CLUSTER_CONFIG) {}

  /** Resolve merged ids to the surviving narrative. */
  resolve(id: string): string {
    let n = this.narratives.get(id);
    while (n && n.mergedInto) n = this.narratives.get(n.mergedInto);
    return n ? n.id : id;
  }

  narrativeOf(postId: string): string | undefined {
    const id = this.postToNarrative.get(postId);
    return id ? this.resolve(id) : undefined;
  }

  scaleCos(c: number): number {
    const { cosFloor, cosCeil } = this.cfg;
    return Math.min(1, Math.max(0, (c - cosFloor) / (cosCeil - cosFloor)));
  }

  /** Fingerprint similarity between a post and a narrative's recent members (text or image). */
  fingerprintSim(p: EnginePost, n: NarrativeState): number {
    let best = 0;
    const members = n.members;
    const start = Math.max(0, members.length - this.cfg.fingerprintWindow);
    const hasText = p.post.text.trim().length > 0;
    for (let i = start; i < members.length && best < 1; i++) {
      const m = members[i];
      if (hasText && m.post.text.trim().length > 0)
        best = Math.max(best, hashSimilarity(hamming64(p.f.simhash, m.f.simhash), 4, 20));
      for (const pi of p.f.images)
        for (const mi of m.f.images) {
          if (pi.sha256 === mi.sha256) return 1;
          let d = 64;
          for (const v of mi.variants) d = Math.min(d, hamming64(pi.phash, v));
          for (const v of pi.variants) d = Math.min(d, hamming64(mi.phash, v));
          best = Math.max(best, hashSimilarity(d, 4, 14));
        }
    }
    return best;
  }

  entitySim(p: EnginePost, n: NarrativeState): number {
    if (p.f.entities.length === 0 || n.entityCounts.size === 0) return 0;
    const size = n.members.length;
    const minFreq = Math.max(1, Math.floor(size * 0.15));
    let hit = 0;
    for (const e of p.f.entities) if ((n.entityCounts.get(e) ?? 0) >= minFreq) hit++;
    return hit / p.f.entities.length;
  }

  /**
   * Whether the post names the narrative's main subject. A narrative with a settled topic (schools,
   * a blackout, tap water) is about that topic; otherwise it is about its most mentioned name.
   * Small narratives have no settled subject yet.
   */
  namesSubject(p: EnginePost, n: NarrativeState): boolean {
    const min = this.cfg.anchorMinMembers;
    if (!min || n.members.length < min || n.entityCounts.size === 0) return true;
    const settled = Math.max(1, Math.floor(n.members.length * 0.15));
    const topics = [...n.entityCounts].filter(([e, c]) => e.startsWith("topic:") && c >= settled).map(([e]) => e);
    if (topics.length) return p.f.entities.some((e) => topics.includes(e));
    let top = 0;
    for (const c of n.entityCounts.values()) top = Math.max(top, c);
    return p.f.entities.some((e) => n.entityCounts.get(e) === top);
  }

  score(p: EnginePost, n: NarrativeState) {
    const embedding = this.scaleCos(centroidCosine(n, p.f.embedding));
    const fingerprint = this.fingerprintSim(p, n);
    const entity = this.namesSubject(p, n) ? this.entitySim(p, n) : 0;
    const { wEmbedding, wFingerprint, wEntity, fingerprintOverride } = this.cfg;
    let total = wEmbedding * embedding + wFingerprint * fingerprint + wEntity * entity;
    if (fingerprint >= fingerprintOverride) total = Math.max(total, fingerprint);
    return { total, parts: { embedding, fingerprint, entity } };
  }

  ingest(p: EnginePost): { assignment: Assignment; merges: MergeEvent[] } {
    let best: NarrativeState | null = null;
    let bestScore = { total: -1, parts: { embedding: 0, fingerprint: 0, entity: 0 } };
    for (const n of this.narratives.values()) {
      if (n.status === "merged") continue;
      // Quick reject on centroid similarity before paying for fingerprints.
      const c = centroidCosine(n, p.f.embedding);
      if (c < this.cfg.cosFloor - 0.05 && p.f.images.length === 0) continue;
      const s = this.score(p, n);
      if (
        s.total > bestScore.total ||
        // Ties go to the larger, more established narrative.
        (s.total === bestScore.total && best && n.members.length > best.members.length)
      ) {
        best = n;
        bestScore = s;
      }
    }

    let assignment: Assignment;
    if (best && bestScore.total >= this.cfg.joinThreshold) {
      const wasCandidate = best.status === "candidate";
      this.addMember(best, p);
      const promoted = wasCandidate && best.members.length >= this.cfg.minActive;
      if (promoted) best.status = "active";
      assignment = {
        postId: p.post.id,
        narrativeId: best.id,
        score: bestScore.total,
        kind: "joined",
        promoted,
        parts: bestScore.parts,
      };
    } else {
      const n = this.create(p);
      assignment = {
        postId: p.post.id,
        narrativeId: n.id,
        score: 1,
        kind: "created",
        promoted: false,
        parts: { embedding: 1, fingerprint: 1, entity: 1 },
      };
    }

    let merges: MergeEvent[] = [];
    if (++this.sinceMerge >= this.cfg.mergeEvery) {
      this.sinceMerge = 0;
      merges = this.mergePass();
    }
    return { assignment, merges };
  }

  private create(p: EnginePost): NarrativeState {
    const id = `N-${String(this.nextId++).padStart(3, "0")}`;
    const n: NarrativeState = {
      id,
      status: this.cfg.minActive <= 1 ? "active" : "candidate",
      mergedInto: null,
      members: [],
      sum: new Float32Array(p.f.embedding.length),
      entityCounts: new Map(),
      platforms: new Set(),
      languages: new Set(),
      firstSeen: p.t,
      lastSeen: p.t,
    };
    this.narratives.set(id, n);
    this.addMember(n, p);
    return n;
  }

  private addMember(n: NarrativeState, p: EnginePost) {
    n.members.push(p);
    for (let i = 0; i < n.sum.length; i++) n.sum[i] += p.f.embedding[i];
    for (const e of p.f.entities) n.entityCounts.set(e, (n.entityCounts.get(e) ?? 0) + 1);
    n.platforms.add(p.post.platform);
    n.languages.add(p.post.lang);
    n.firstSeen = Math.min(n.firstSeen, p.t);
    n.lastSeen = Math.max(n.lastSeen, p.t);
    this.postToNarrative.set(p.post.id, n.id);
  }

  /** Merge active narratives whose centroids have converged. The older id survives. */
  mergePass(): MergeEvent[] {
    const events: MergeEvent[] = [];
    const active = [...this.narratives.values()]
      .filter((n) => n.status === "active")
      .sort((a, b) => a.firstSeen - b.firstSeen);
    for (let i = 0; i < active.length; i++) {
      const a = active[i];
      if (a.status !== "active") continue;
      for (let j = i + 1; j < active.length; j++) {
        const b = active[j];
        if (b.status !== "active") continue;
        const sim = this.scaleCos(centroidPairCosine(a, b));
        if (sim < this.cfg.mergeThreshold) continue;
        // Require shared entities too, so two stories about the same topic but different places stay apart.
        if (!sharesEntities(a, b)) continue;
        for (const m of b.members) this.addMember(a, m);
        b.status = "merged";
        b.mergedInto = a.id;
        events.push({ from: b.id, into: a.id, similarity: sim });
      }
    }
    return events;
  }

  active(): NarrativeState[] {
    return [...this.narratives.values()].filter((n) => n.status === "active");
  }
}

function centroidPairCosine(a: NarrativeState, b: NarrativeState): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.sum.length; i++) {
    dot += a.sum[i] * b.sum[i];
    na += a.sum[i] * a.sum[i];
    nb += b.sum[i] * b.sum[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

function topEntities(n: NarrativeState): Set<string> {
  const minFreq = Math.max(1, Math.floor(n.members.length * 0.25));
  return new Set([...n.entityCounts].filter(([, c]) => c >= minFreq).map(([e]) => e));
}

function sharesEntities(a: NarrativeState, b: NarrativeState): boolean {
  const ta = topEntities(a);
  const tb = topEntities(b);
  if (ta.size === 0 || tb.size === 0) return true;
  for (const e of ta) if (tb.has(e)) return true;
  return false;
}

/** The member closest to the centroid: the narrative's most representative wording. */
export function medoid(n: NarrativeState, prefer?: Lang): EnginePost {
  let best = n.members[0];
  let bestScore = -Infinity;
  for (const m of n.members) {
    if (!m.post.text.trim()) continue;
    const s = centroidCosine(n, m.f.embedding) + (prefer && m.post.lang === prefer ? 0.05 : 0);
    if (s > bestScore) {
      bestScore = s;
      best = m;
    }
  }
  return best;
}

export { cosine };
