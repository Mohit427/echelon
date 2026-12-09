/**
 * Offline grouping for batch uploads. Without the meaning model, posts of a claim the
 * feed has never seen have no meaning vector, and the clusterer would leave each one on
 * its own. Posts in the batch that clearly restate each other (the borrowing rule:
 * same words, a close fingerprint, or most claim words in common, plus a shared name)
 * get one group marker: a fixed pseudo-random unit direction that matches nothing else.
 * It is a grouping, not a meaning, and is never stored as one.
 */
import type { Post } from "../contracts";
import { simhash64 } from "../fingerprint";
import type { EntityLinker } from "../narratives/entities";
import type { EnginePost } from "../narratives/features";
import { borrowMeaning } from "./borrow";

export function groupMarkers(texts: string[], linker: EntityLinker, nameWords: Set<string>, dim: number): Float32Array[] {
  const known: EnginePost[] = texts.map((raw, i) => {
    const text = raw.trim();
    return { post: { id: String(i), text } as Post, t: i, f: { postId: String(i), embedding: new Float32Array(0), simhash: simhash64(text), images: [], entities: linker.link(text) } };
  });
  const parent = texts.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 1; i < known.length; i++) {
    const k = known[i];
    const up = { text: k.post.text, simhash: k.f.simhash, entities: k.f.entities };
    // People retell real news in their own words, so within one batch a looser rule also groups posts that
    // name the same two places or organisations and share two claim words.
    const hit = borrowMeaning(up, known.slice(0, i), { nameWords }) ?? borrowMeaning(up, known.slice(0, i), { nameWords, minEntities: 2, minOverlap: 0.34, minSharedWords: 2 });
    if (hit) parent[find(i)] = find(Number(hit.from.post.id));
  }
  const markers = new Map<number, Float32Array>();
  return texts.map((_, i) => {
    const g = find(i);
    let v = markers.get(g);
    if (!v) {
      v = unitFrom(Number(known[g].f.simhash & 0xffffffffn), dim);
      markers.set(g, v);
    }
    return v;
  });
}

/** A deterministic pseudo-random unit vector (xorshift32). */
function unitFrom(seed: number, dim: number): Float32Array {
  let x = (seed ^ 0x9e3779b9) >>> 0 || 1;
  const v = new Float32Array(dim);
  let norm = 0;
  for (let d = 0; d < dim; d++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    v[d] = ((x >>> 0) / 0xffffffff) * 2 - 1;
    norm += v[d] * v[d];
  }
  for (let d = 0; d < dim; d++) v[d] /= Math.sqrt(norm);
  return v;
}
