import fs from "node:fs";
import path from "node:path";
import type { FeaturesData, SeedData } from "../../engine/runtime/engine";
import type { GroundTruth } from "../../simulator/generate";

export const ROOT = path.resolve(import.meta.dirname, "../..");

export function loadSeedData() {
  const read = (p: string) => fs.readFileSync(path.join(ROOT, p));
  const seed: SeedData = JSON.parse(read("public/data/seed.json").toString("utf8"));
  const features: FeaturesData = JSON.parse(read("public/data/features.json").toString("utf8"));
  const buf = read("public/data/embeddings.bin");
  const embeddings = new Int8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  const truth: GroundTruth = JSON.parse(read("data/ground-truth.json").toString("utf8"));
  return { seed, features, embeddings, truth };
}
