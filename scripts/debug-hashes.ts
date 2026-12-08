/** Diagnostics: pairwise pHash / dHash distances between seed images. */
import fs from "node:fs";
import { fromHex64, hamming64 } from "../engine/fingerprint/hamming";
import { ROOT, loadSeedData } from "./lib/load";
const { features } = loadSeedData();
const manifest = JSON.parse(fs.readFileSync(ROOT + "/public/data/media-manifest.json", "utf8"));
const ids = process.argv.slice(2);
const f = (id: string) => features.images[manifest[id].sha256];
console.log("pair".padEnd(48), "pHash  dHash  bestVariant");
for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
  const a = f(ids[i]), b = f(ids[j]);
  const ph = hamming64(fromHex64(a.phash), fromHex64(b.phash));
  const dh = hamming64(fromHex64(a.dhash), fromHex64(b.dhash));
  const v = Math.min(...a.variants.map((x) => hamming64(fromHex64(x), fromHex64(b.phash))), ...b.variants.map((x) => hamming64(fromHex64(x), fromHex64(a.phash))));
  console.log(`${ids[i]} ~ ${ids[j]}`.padEnd(48), String(ph).padStart(5), String(dh).padStart(6), String(v).padStart(8));
}
