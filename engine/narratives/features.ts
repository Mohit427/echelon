import type { Post } from "../contracts";

/** Everything the engine needs about one post beyond the post itself. */
export interface PostFeatures {
  postId: string;
  /** L2-normalised embedding (multilingual-e5-small, 384-d). */
  embedding: Float32Array;
  simhash: bigint;
  /** Per media item (images and video posters): full-frame pHash and its crop variants. */
  images: ImageFeature[];
  /** Canonical entity ids from the gazetteer linker. */
  entities: string[];
}

export interface ImageFeature {
  mediaId: string;
  sha256: string;
  phash: bigint;
  dhash: bigint;
  /** cropVariantHashes(): full frame first, then crops. */
  variants: bigint[];
  aspect: number;
}

export interface EnginePost {
  post: Post;
  f: PostFeatures;
  /** createdAt as epoch ms, cached. */
  t: number;
}

export function cosine(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export function normalize(v: Float32Array): Float32Array {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i] * v[i];
  n = Math.sqrt(n) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / n;
  return out;
}
