import type { Post } from "../contracts";
import { simhash64 } from "../fingerprint/simhash";
import type { EnginePost, ImageFeature } from "../narratives/features";
import { normalize } from "../narratives/features";

const T0 = Date.parse("2026-12-07T00:30:00Z");

/** Unit vector pointing mostly along `axis`, with a small seeded wobble. */
export function vec(axis: number, wobble = 0, dim = 16): Float32Array {
  const v = new Float32Array(dim);
  v[axis] = 1;
  v[(axis + 1) % dim] = wobble;
  return normalize(v);
}

let n = 0;
export function ep(opts: {
  text: string;
  axis: number;
  wobble?: number;
  minute?: number;
  lang?: "en" | "hi";
  entities?: string[];
  images?: Partial<ImageFeature>[];
  parentId?: string | null;
  id?: string;
  platform?: Post["platform"];
}): EnginePost {
  const id = opts.id ?? `T-${++n}`;
  const t = T0 + (opts.minute ?? n) * 60_000;
  return {
    t,
    post: {
      id,
      platform: opts.platform ?? "chirp",
      authorId: "A-test",
      createdAt: new Date(t).toISOString(),
      text: opts.text,
      lang: opts.lang ?? "en",
      media: [],
      parentId: opts.parentId ?? null,
      relation: opts.parentId ? "repost" : "none",
      forwardCount: 0,
    },
    f: {
      postId: id,
      embedding: vec(opts.axis, opts.wobble ?? 0),
      simhash: simhash64(opts.text),
      entities: opts.entities ?? [],
      images: (opts.images ?? []).map((im, i) => ({
        mediaId: `${id}-m${i}`,
        sha256: im.sha256 ?? "0".repeat(64),
        phash: im.phash ?? 0n,
        dhash: im.dhash ?? 0n,
        variants: im.variants ?? [im.phash ?? 0n],
        aspect: im.aspect ?? 1.333,
      })),
    },
  };
}
