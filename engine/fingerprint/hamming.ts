/** 64-bit hashes are bigint in memory and 16-char hex on the wire. */
const MASK64 = (1n << 64n) - 1n;

export const toHex64 = (h: bigint) => (h & MASK64).toString(16).padStart(16, "0");
export const fromHex64 = (hex: string) => BigInt("0x" + hex);

/** Popcount over the two 32-bit halves (avoids a 64-step bigint loop). */
function popcount32(x: number): number {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  x = (x + (x >>> 4)) & 0x0f0f0f0f;
  return Math.imul(x, 0x01010101) >>> 24;
}

export function hamming64(a: bigint, b: bigint): number {
  const x = (a ^ b) & MASK64;
  return popcount32(Number(x & 0xffffffffn)) + popcount32(Number(x >> 32n));
}

/** Similarity in [0, 1]: 1 at distance <= full, 0 at distance >= zero, linear between. */
export function hashSimilarity(distance: number, full: number, zero: number): number {
  if (distance <= full) return 1;
  if (distance >= zero) return 0;
  return 1 - (distance - full) / (zero - full);
}
