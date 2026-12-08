/**
 * Precomputes everything the browser engine needs for the seed feed:
 *  - multilingual-e5-small embeddings (int8-quantised) -> public/data/embeddings.bin
 *  - SimHash, entity ids, image hashes (pHash, dHash, crop variants) -> public/data/features.json
 *  - known-image hash index for provenance -> public/data/hash-index.json
 *  - gazetteer for the entity linker -> public/data/gazetteer.json
 *
 *   npx tsx scripts/precompute.ts
 * First run downloads the e5-small weights (~120 MB) into the transformers.js cache.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { pipeline } from "@huggingface/transformers";
import type { Post } from "../engine/contracts";
import { cropVariantHashes, dhash64, phash64, simhash64, toHex64, trimUniformBorders, type Gray } from "../engine/fingerprint";
import { EntityLinker } from "../engine/narratives/entities";
import { quantizeInt8 } from "../engine/util/quant";
import { ARCHIVE, type MediaManifest } from "../simulator/assets";
import type { SeedFeed } from "../simulator/generate";
import { GAZETTEER } from "../simulator/world";

const ROOT = path.resolve(import.meta.dirname, "..");
const DATA = path.join(ROOT, "public/data");
export const EMBED_MODEL = "Xenova/multilingual-e5-small";

export interface ImageFeatureJson {
  phash: string;
  dhash: string;
  variants: string[];
  aspect: number;
}
export interface FeaturesJson {
  model: string;
  dim: number;
  scale: number;
  /** Row order of embeddings.bin. */
  order: string[];
  posts: Record<string, { simhash: string; entities: string[]; media: string[] }>;
  /** Keyed by sha256 of the media file. */
  images: Record<string, ImageFeatureJson>;
}

async function grayOf(file: string): Promise<{ gray: Gray; aspect: number }> {
  const { data, info } = await sharp(file).grayscale().raw().toBuffer({ resolveWithObject: true });
  const gray = trimUniformBorders({ width: info.width, height: info.height, data: new Uint8Array(data) });
  return { gray, aspect: gray.width / gray.height };
}

async function imageFeature(file: string): Promise<ImageFeatureJson> {
  const { gray, aspect } = await grayOf(file);
  return {
    phash: toHex64(phash64(gray)),
    dhash: toHex64(dhash64(gray)),
    variants: cropVariantHashes(gray).map(toHex64),
    aspect: Math.round(aspect * 1000) / 1000,
  };
}

async function main() {
  const feed: SeedFeed = JSON.parse(fs.readFileSync(path.join(DATA, "seed.json"), "utf8"));
  const manifest: MediaManifest = JSON.parse(fs.readFileSync(path.join(DATA, "media-manifest.json"), "utf8"));
  const linker = new EntityLinker(GAZETTEER);
  const t0 = Date.now();

  // ── Embeddings (deduplicated by text) ──
  const unique = [...new Set(feed.posts.map((p: Post) => p.text))];
  console.log(`embedding ${unique.length} unique texts with ${EMBED_MODEL}…`);
  const extractor = await pipeline("feature-extraction", EMBED_MODEL, { dtype: "q8" });
  const vecByText = new Map<string, Float32Array>();
  const BATCH = 32;
  for (let i = 0; i < unique.length; i += BATCH) {
    const batch = unique.slice(i, i + BATCH);
    // e5 expects a "query: " prefix for symmetric similarity.
    const out = await extractor(batch.map((t) => "query: " + t), { pooling: "mean", normalize: true });
    const dim = out.dims[1];
    const data = out.data as Float32Array;
    batch.forEach((t, j) => vecByText.set(t, data.slice(j * dim, (j + 1) * dim)));
    process.stdout.write(`\r  ${Math.min(i + BATCH, unique.length)}/${unique.length}`);
  }
  console.log(` (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  const dim = vecByText.values().next().value!.length;
  const order = feed.posts.map((p) => p.id);
  const flat = new Float32Array(order.length * dim);
  feed.posts.forEach((p, i) => flat.set(vecByText.get(p.text)!, i * dim));
  const { data: q, scale } = quantizeInt8(flat);
  fs.writeFileSync(path.join(DATA, "embeddings.bin"), Buffer.from(q.buffer, q.byteOffset, q.byteLength));

  // ── Image features (deduplicated by sha256) ──
  const fileBySha = new Map<string, string>();
  for (const m of Object.values(manifest)) {
    const rel = m.type === "video" ? m.poster! : m.src;
    fileBySha.set(m.sha256, path.join(ROOT, "public", rel));
  }
  const images: FeaturesJson["images"] = {};
  for (const [sha, file] of fileBySha) images[sha] = await imageFeature(file);

  const posts: FeaturesJson["posts"] = {};
  for (const p of feed.posts)
    posts[p.id] = { simhash: toHex64(simhash64(p.text)), entities: linker.link(p.text), media: p.media.map((m) => m.sha256) };

  const features: FeaturesJson = { model: EMBED_MODEL, dim, scale, order, posts, images };
  fs.writeFileSync(path.join(DATA, "features.json"), JSON.stringify(features));

  // ── Known-image index (provenance) ──
  const index = [];
  for (const a of ARCHIVE) {
    const m = manifest[a.asset];
    index.push({ id: `K-${a.asset}`, src: m.src, sha256: m.sha256, year: a.year, outlet: a.outlet, caption: a.caption, ...images[m.sha256] });
  }
  fs.writeFileSync(path.join(DATA, "hash-index.json"), JSON.stringify(index, null, 1));
  fs.writeFileSync(path.join(DATA, "gazetteer.json"), JSON.stringify(GAZETTEER));

  const size = (f: string) => (fs.statSync(path.join(DATA, f)).size / 1024).toFixed(0) + " KB";
  console.log(`dim ${dim}, scale ${scale.toExponential(3)}, images ${Object.keys(images).length}`);
  console.log(`embeddings.bin ${size("embeddings.bin")}, features.json ${size("features.json")}, hash-index ${index.length}`);
  const withEnt = Object.values(posts).filter((p) => p.entities.length).length;
  console.log(`posts with entities: ${withEnt}/${feed.posts.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
