import { tokenize } from "../util/text";

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK64 = (1n << 64n) - 1n;

/** FNV-1a 64-bit over the UTF-16 code units of a string. */
export function fnv1a64(s: string): bigint {
  let h = FNV_OFFSET;
  for (let i = 0; i < s.length; i++) {
    h ^= BigInt(s.charCodeAt(i));
    h = (h * FNV_PRIME) & MASK64;
  }
  return h;
}

/**
 * 64-bit SimHash over word unigrams (weight 1) and bigrams (weight 2).
 * Bigrams make word order matter, so a template with one swapped word stays close
 * but a different sentence with the same vocabulary does not.
 */
export function simhash64(text: string): bigint {
  const tokens = tokenize(text);
  if (tokens.length === 0) return 0n;
  const features = new Map<string, number>();
  for (let i = 0; i < tokens.length; i++) {
    features.set(tokens[i], (features.get(tokens[i]) ?? 0) + 1);
    if (i + 1 < tokens.length) {
      const bg = tokens[i] + " " + tokens[i + 1];
      features.set(bg, (features.get(bg) ?? 0) + 2);
    }
  }
  const v = new Float64Array(64);
  for (const [feat, w] of features) {
    const h = fnv1a64(feat);
    const lo = Number(h & 0xffffffffn);
    const hi = Number(h >> 32n);
    for (let b = 0; b < 32; b++) {
      v[b] += (lo >>> b) & 1 ? w : -w;
      v[b + 32] += (hi >>> b) & 1 ? w : -w;
    }
  }
  let out = 0n;
  for (let b = 63; b >= 0; b--) out = (out << 1n) | (v[b] > 0 ? 1n : 0n);
  return out;
}
