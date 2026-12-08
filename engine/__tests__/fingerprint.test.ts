import { describe, expect, it } from "vitest";
import {
  BKTree,
  cropGray,
  cropVariantHashes,
  dhash64,
  fromHex64,
  hamming64,
  phash64,
  simhash64,
  toHex64,
  type Gray,
} from "../fingerprint";
import { mulberry32 } from "../util/rng";

/** A deterministic "photo": smooth gradients plus a few blobs, seeded. */
function scene(seed: number, w = 320, h = 240): Gray {
  const rng = mulberry32(seed);
  const blobs = Array.from({ length: 6 }, () => ({
    x: rng() * w,
    y: rng() * h,
    r: 20 + rng() * 60,
    v: rng() * 200 - 100,
  }));
  const gx = rng() * 2 - 1;
  const gy = rng() * 2 - 1;
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 128 + gx * (x - w / 2) * 0.4 + gy * (y - h / 2) * 0.4;
      for (const b of blobs) {
        const d2 = (x - b.x) ** 2 + (y - b.y) ** 2;
        v += b.v * Math.exp(-d2 / (2 * b.r * b.r));
      }
      data[y * w + x] = Math.max(0, Math.min(255, v));
    }
  return { width: w, height: h, data };
}

function addNoise(img: Gray, amp: number, seed: number): Gray {
  const rng = mulberry32(seed);
  const data = new Uint8Array(img.data.length);
  for (let i = 0; i < data.length; i++) data[i] = Math.max(0, Math.min(255, img.data[i] + (rng() - 0.5) * 2 * amp));
  return { ...img, data };
}

function overlayBox(img: Gray): Gray {
  const data = Uint8Array.from(img.data);
  // A caption bar across the bottom 18%, like a forwarded "BREAKING" overlay.
  for (let y = Math.floor(img.height * 0.82); y < img.height; y++)
    for (let x = 0; x < img.width; x++) data[y * img.width + x] = 250;
  return { ...img, data };
}

function rescale(img: Gray, w: number, h: number): Gray {
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      data[y * w + x] = img.data[Math.floor((y * img.height) / h) * img.width + Math.floor((x * img.width) / w)];
  return { width: w, height: h, data };
}

describe("hamming + hex", () => {
  it("round-trips hex and counts bits", () => {
    const a = 0xffff_0000_ffff_0000n;
    expect(fromHex64(toHex64(a))).toBe(a);
    expect(hamming64(a, 0n)).toBe(32);
    expect(hamming64(a, a)).toBe(0);
    expect(hamming64((1n << 64n) - 1n, 0n)).toBe(64);
  });
});

describe("simhash64", () => {
  const base = "Velmora Water Board confirms chemical leak in Kastrel Bay supply, do not drink tap water today";
  it("is stable", () => expect(simhash64(base)).toBe(simhash64(base)));
  it("keeps templated near-duplicates close", () => {
    const variant = "Velmora Water Board confirms chemical leak in Kastrel Bay supply!! do not drink tap water today 🚨";
    expect(hamming64(simhash64(base), simhash64(variant))).toBeLessThanOrEqual(6);
  });
  it("separates unrelated text", () => {
    const other = "Great match at the Dunmere Ridge stadium tonight, the home side won by six wickets";
    expect(hamming64(simhash64(base), simhash64(other))).toBeGreaterThanOrEqual(20);
  });
  it("handles Devanagari", () => {
    const hi = "वेलमोरा जल बोर्ड ने केस्ट्रेल बे की सप्लाई में रिसाव की पुष्टि की";
    expect(simhash64(hi)).not.toBe(0n);
    expect(hamming64(simhash64(hi), simhash64(hi + " 🙏"))).toBe(0);
  });
});

describe("pHash / dHash", () => {
  const img = scene(1);
  it("is identical for identical pixels", () => expect(phash64(img)).toBe(phash64(scene(1))));
  it("survives re-encode noise and rescale", () => {
    expect(hamming64(phash64(img), phash64(addNoise(img, 12, 9)))).toBeLessThanOrEqual(4);
    expect(hamming64(phash64(img), phash64(rescale(img, 200, 150)))).toBeLessThanOrEqual(4);
    expect(hamming64(dhash64(img), dhash64(addNoise(img, 8, 3)))).toBeLessThanOrEqual(8);
  });
  it("moves a moderate amount under an overlay", () => {
    const d = hamming64(phash64(img), phash64(overlayBox(img)));
    expect(d).toBeGreaterThanOrEqual(3);
    expect(d).toBeLessThanOrEqual(24);
  });
  it("separates different scenes", () => {
    let min = 64;
    for (let s = 2; s < 12; s++) min = Math.min(min, hamming64(phash64(img), phash64(scene(s))));
    expect(min).toBeGreaterThanOrEqual(14);
  });
  it("finds a crop through the crop variants", () => {
    const crop = cropGray(img, img.width * 0.15, img.height * 0.15, img.width * 0.7, img.height * 0.7);
    const direct = hamming64(phash64(img), phash64(crop));
    const viaVariants = Math.min(...cropVariantHashes(img).map((v) => hamming64(v, phash64(crop))));
    expect(viaVariants).toBeLessThanOrEqual(4);
    expect(viaVariants).toBeLessThan(direct);
  });
});

describe("BKTree", () => {
  it("returns exactly the items within radius, nearest first", () => {
    const rng = mulberry32(7);
    const tree = new BKTree<number>();
    const hashes: bigint[] = [];
    for (let i = 0; i < 500; i++) {
      const h = (BigInt(Math.floor(rng() * 2 ** 32)) << 32n) | BigInt(Math.floor(rng() * 2 ** 32));
      hashes.push(h);
      tree.add(h, i);
    }
    const q = hashes[42] ^ 0b1011n; // 3 bits away from item 42
    const hits = tree.search(q, 10);
    const brute = hashes.map((h, i) => ({ i, d: hamming64(h, q) })).filter((x) => x.d <= 10);
    expect(hits.map((h) => h.item).sort()).toEqual(brute.map((b) => b.i).sort());
    expect(hits[0]).toEqual({ item: 42, distance: 3 });
    expect(tree.nearest(q)?.item).toBe(42);
  });
});
