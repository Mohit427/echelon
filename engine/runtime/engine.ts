/**
 * The Echelon engine runtime: replays a feed in time order through online
 * clustering and serves narrative snapshots. Pure TypeScript, runs in the Web
 * Worker, in Vitest, and in Node scripts.
 */
import type { Account, Lang, Lineage, Narrative, Platform, Post } from "../contracts";
import { fromHex64 } from "../fingerprint/hamming";
import { buildLineage } from "../lineage/tree";
import {
  DEFAULT_CLUSTER_CONFIG,
  NarrativeClusterer,
  medoid,
  type Assignment,
  type ClusterConfig,
  type MergeEvent,
  type NarrativeState,
} from "../narratives/cluster";
import type { EnginePost, ImageFeature, PostFeatures } from "../narratives/features";
import { dequantizeRow } from "../util/quant";

export interface FeaturesData {
  model: string;
  dim: number;
  scale: number;
  order: string[];
  posts: Record<string, { simhash: string; entities: string[]; media: string[] }>;
  images: Record<string, { phash: string; dhash: string; variants: string[]; aspect: number }>;
}

export interface SeedData {
  simStart: string;
  simEnd: string;
  accounts: Account[];
  posts: Post[];
}

/** What the War Room needs per narrative every tick. Small and cloneable. */
export interface NarrativeSummary {
  id: string;
  status: NarrativeState["status"];
  size: number;
  claim: string;
  claimLang: Lang;
  platforms: Platform[];
  languages: Lang[];
  firstSeen: number;
  lastSeen: number;
  /** Members in the trailing simulated hour. */
  velocity: number;
  /** 0..1 spread pressure from size, velocity and platform reach. Not a verdict. */
  spread: number;
  hasMedia: boolean;
  /** Most frequent entity ids (up to 3), for linking related narratives. */
  entities: string[];
  /** Member count per platform. */
  platformCounts: Record<Platform, number>;
}

export type EngineEvent =
  | { type: "assigned"; t: number; postId: string; a: Assignment }
  | { type: "promoted"; t: number; narrativeId: string; postId: string }
  | { type: "merged"; t: number; m: MergeEvent };

const HOUR = 3_600_000;

export class EchelonEngine {
  readonly clusterer: NarrativeClusterer;
  readonly posts: Post[];
  readonly accounts = new Map<string, Account>();
  private engPosts = new Map<string, EnginePost>();
  private rowOf = new Map<string, number>();
  private cursor = 0;
  /** Simulated time up to which posts have been ingested. */
  now: number;

  constructor(
    seed: SeedData,
    private features: FeaturesData,
    private embeddings: Int8Array,
    cfg: ClusterConfig = DEFAULT_CLUSTER_CONFIG,
  ) {
    this.posts = seed.posts.slice().sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    for (const a of seed.accounts) this.accounts.set(a.id, a);
    features.order.forEach((id, i) => this.rowOf.set(id, i));
    this.clusterer = new NarrativeClusterer(cfg);
    this.now = Date.parse(seed.simStart);
  }

  get ingestedCount() {
    return this.cursor;
  }

  enginePost(post: Post): EnginePost {
    const cached = this.engPosts.get(post.id);
    if (cached) return cached;
    const f = this.features.posts[post.id];
    const row = this.rowOf.get(post.id)!;
    const images: ImageFeature[] = post.media.flatMap((m) => {
      const img = this.features.images[m.sha256];
      if (!img) return [];
      return [
        {
          mediaId: m.id,
          sha256: m.sha256,
          phash: fromHex64(img.phash),
          dhash: fromHex64(img.dhash),
          variants: img.variants.map(fromHex64),
          aspect: img.aspect,
        },
      ];
    });
    const ep: EnginePost = {
      post,
      t: Date.parse(post.createdAt),
      f: {
        postId: post.id,
        embedding: dequantizeRow(this.embeddings, row, this.features.dim, this.features.scale),
        simhash: fromHex64(f.simhash),
        images,
        entities: f.entities,
      },
    };
    this.engPosts.set(post.id, ep);
    return ep;
  }

  /** Ingest every post with createdAt <= t. Returns what happened, in order. */
  advanceTo(t: number): EngineEvent[] {
    const events: EngineEvent[] = [];
    while (this.cursor < this.posts.length && Date.parse(this.posts[this.cursor].createdAt) <= t) {
      const ep = this.enginePost(this.posts[this.cursor++]);
      const { assignment, merges } = this.clusterer.ingest(ep);
      events.push({ type: "assigned", t: ep.t, postId: ep.post.id, a: assignment });
      if (assignment.promoted) events.push({ type: "promoted", t: ep.t, narrativeId: assignment.narrativeId, postId: ep.post.id });
      for (const m of merges) events.push({ type: "merged", t: ep.t, m });
    }
    this.now = Math.max(this.now, t);
    return events;
  }

  /**
   * Ingest a post from outside the feed (a judge's upload) with features computed
   * in the browser. It lands after everything already read.
   */
  ingestExternal(post: Post, f: PostFeatures): { assignment: Assignment; merges: MergeEvent[]; ep: EnginePost } {
    const ep: EnginePost = { post, f, t: Date.parse(post.createdAt) };
    this.engPosts.set(post.id, ep);
    this.posts.push(post);
    this.cursor = this.posts.length;
    const r = this.clusterer.ingest(ep);
    return { ...r, ep };
  }

  /** Every ingested post's engine view, for agents. */
  enginePostsOf(ids: string[]): EnginePost[] {
    return ids.map((id) => this.engPosts.get(id) ?? this.enginePost(this.posts.find((p) => p.id === id)!));
  }

  runAll(): EngineEvent[] {
    return this.advanceTo(Infinity);
  }

  summary(n: NarrativeState): NarrativeSummary {
    const rep = medoid(n, "en");
    const velocity = n.members.filter((m) => m.t > this.now - HOUR).length;
    const spread = 1 - Math.exp(-(n.members.length / 40 + velocity / 25 + (n.platforms.size - 1) * 0.35));
    return {
      id: n.id,
      status: n.status,
      size: n.members.length,
      claim: rep.post.text,
      claimLang: rep.post.lang,
      platforms: [...n.platforms],
      languages: [...n.languages],
      firstSeen: n.firstSeen,
      lastSeen: n.lastSeen,
      velocity,
      spread: Math.round(spread * 1000) / 1000,
      hasMedia: n.members.some((m) => m.post.media.length > 0),
      entities: [...n.entityCounts]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([e]) => e),
      platformCounts: n.members.reduce(
        (acc, m) => ((acc[m.post.platform] += 1), acc),
        { chirp: 0, relay: 0, reel: 0 } as Record<Platform, number>,
      ),
    };
  }

  /** Active narratives (and, optionally, candidates), largest first. */
  narratives(includeCandidates = false): NarrativeSummary[] {
    return [...this.clusterer.narratives.values()]
      .filter((n) => n.status === "active" || (includeCandidates && n.status === "candidate"))
      .map((n) => this.summary(n))
      .sort((a, b) => b.size - a.size);
  }

  lineage(id: string): Lineage | null {
    const n = this.clusterer.narratives.get(this.clusterer.resolve(id));
    return n ? buildLineage(n.members) : null;
  }

  /** Full contract-shaped narrative. Coordination and verdict arrive in later milestones. */
  narrative(id: string): Narrative | null {
    const n = this.clusterer.narratives.get(this.clusterer.resolve(id));
    if (!n) return null;
    const s = this.summary(n);
    return {
      id: n.id,
      canonicalClaim: s.claim,
      memberIds: n.members.map((m) => m.post.id),
      platforms: s.platforms,
      languages: s.languages,
      firstSeen: new Date(n.firstSeen).toISOString(),
      lastSeen: new Date(n.lastSeen).toISOString(),
      velocity: s.velocity,
      risk: s.spread,
      status: n.status,
      mergedInto: n.mergedInto,
      lineage: buildLineage(n.members),
      coordination: null,
      verdict: null,
    };
  }

  /** postId -> narrativeId for every ingested post (merges resolved). */
  assignments(): Map<string, string> {
    const out = new Map<string, string>();
    for (let i = 0; i < this.cursor; i++) {
      const id = this.posts[i].id;
      out.set(id, this.clusterer.narrativeOf(id)!);
    }
    return out;
  }
}
