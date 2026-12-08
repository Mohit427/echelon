import type { Lineage, LineageEdge } from "../contracts";
import { hamming64 } from "../fingerprint/hamming";
import { cosine, type EnginePost } from "../narratives/features";
import { bestImagePair, labelEdge } from "./edgeLabel";

export interface LineageConfig {
  wTime: number;
  wImage: number;
  wText: number;
  /** A time gap this long (ms) costs the full time weight. */
  timeScale: number;
}

export const DEFAULT_LINEAGE_CONFIG: LineageConfig = {
  wTime: 0.15,
  wImage: 0.45,
  wText: 0.4,
  timeScale: 3 * 60 * 60 * 1000,
};

/** Cost of `parent` being the source of `child`. Lower is more likely. */
export function edgeCost(parent: EnginePost, child: EnginePost, cfg = DEFAULT_LINEAGE_CONFIG): number {
  const dt = Math.max(0, child.t - parent.t);
  const time = Math.min(1, dt / cfg.timeScale);

  const img = bestImagePair(parent, child);
  const pImg = parent.f.images.length > 0;
  const cImg = child.f.images.length > 0;
  const image = img
    ? Math.min(1, Math.min(img.direct, img.viaCrop) / 24)
    : pImg !== cImg
      ? 0.7 // one has media and the other does not: weak evidence of descent
      : 0.35; // neither has media: neutral

  let text = 0.5;
  const pt = parent.post.text.trim();
  const ct = child.post.text.trim();
  if (pt && ct) {
    const surface = Math.min(1, hamming64(parent.f.simhash, child.f.simhash) / 28);
    // Translations share meaning, not surface form: let the embedding speak for them.
    const semantic = Math.min(1, Math.max(0, (1 - cosine(parent.f.embedding, child.f.embedding)) / 0.2));
    text = Math.min(surface, semantic + 0.1);
  }

  return cfg.wTime * time + cfg.wImage * image + cfg.wText * text;
}

/**
 * Mutation lineage for one narrative. Every edge points back in time, so the
 * minimum-cost spanning arborescence decomposes: each post independently takes
 * its cheapest earlier member as parent. Platform-exposed parents (reposts,
 * quotes, replies) win outright. Patient zero is the earliest member.
 */
export function buildLineage(members: EnginePost[], cfg = DEFAULT_LINEAGE_CONFIG): Lineage | null {
  if (members.length === 0) return null;
  const sorted = members.slice().sort((a, b) => a.t - b.t || a.post.id.localeCompare(b.post.id));
  const byId = new Map(sorted.map((m) => [m.post.id, m]));
  const edges: LineageEdge[] = [];

  for (let i = 1; i < sorted.length; i++) {
    const child = sorted[i];
    const explicitParent = child.post.parentId ? byId.get(child.post.parentId) : undefined;
    let parent: EnginePost;
    let cost: number;
    if (explicitParent && explicitParent.t <= child.t) {
      parent = explicitParent;
      cost = edgeCost(parent, child, cfg);
    } else {
      parent = sorted[0];
      cost = Infinity;
      for (let j = 0; j < i; j++) {
        const c = edgeCost(sorted[j], child, cfg);
        if (c < cost) {
          cost = c;
          parent = sorted[j];
        }
      }
    }
    edges.push({
      parentId: parent.post.id,
      childId: child.post.id,
      labels: labelEdge(parent, child),
      cost: Math.round(cost * 1000) / 1000,
      explicit: Boolean(explicitParent),
    });
  }

  return { rootId: sorted[0].post.id, edges };
}
