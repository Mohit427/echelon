/**
 * Generates the seed feed and its ground truth.
 *   npx tsx scripts/generate-seed.ts
 * Writes public/data/seed.json (served) and data/ground-truth.json (never served).
 */
import fs from "node:fs";
import path from "node:path";
import { Account, Post } from "../engine/contracts";
import type { MediaManifest } from "../simulator/assets";
import { generateSeed } from "../simulator/generate";

export const SEED = 20271;
const ROOT = path.resolve(import.meta.dirname, "..");

const manifest: MediaManifest = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/media-manifest.json"), "utf8"));
const { feed, truth } = generateSeed(SEED, manifest);

// Contracts are the single source of truth: fail loudly on any drift.
feed.posts.forEach((p) => Post.parse(p));
feed.accounts.forEach((a) => Account.parse(a));

fs.writeFileSync(path.join(ROOT, "public/data/seed.json"), JSON.stringify(feed));
fs.writeFileSync(path.join(ROOT, "data/ground-truth.json"), JSON.stringify(truth, null, 1));

const count = <T,>(xs: T[], key: (x: T) => string) =>
  xs.reduce<Record<string, number>>((acc, x) => ((acc[key(x)] = (acc[key(x)] ?? 0) + 1), acc), {});
console.log(`posts ${feed.posts.length}, accounts ${feed.accounts.length}`);
console.log("platform", count(feed.posts, (p) => p.platform));
console.log("lang", count(feed.posts, (p) => p.lang));
console.log("with media", feed.posts.filter((p) => p.media.length).length);
console.log("explicit parents", feed.posts.filter((p) => p.parentId).length, "gt edges", truth.edges.length);
for (const s of truth.stories) console.log(`  ${s.id.padEnd(5)} ${s.kind.padEnd(9)} ${String(s.postIds.length).padStart(3)}  ${s.claim.slice(0, 70)}`);
console.log("noise", Object.values(truth.storyOf).filter((v) => v === null).length);
console.log(`seed.json ${(fs.statSync(path.join(ROOT, "public/data/seed.json")).size / 1024).toFixed(0)} KB`);
