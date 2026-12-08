/**
 * Perceptual image hashes over a grayscale buffer. The caller turns pixels into
 * grayscale (OffscreenCanvas in the browser, sharp in Node) so the hashes are
 * identical everywhere and this file stays pure.
 */
export interface Gray {
  width: number;
  height: number;
  /** Row-major luminance, 0..255, length = width * height. */
  data: Uint8Array | Uint8ClampedArray | Float32Array;
}

/** RGBA (canvas ImageData layout) to luminance, Rec. 601 weights. */
export function rgbaToGray(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Gray {
  const out = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    out[i] = (rgba[p] * 299 + rgba[p + 1] * 587 + rgba[p + 2] * 114) / 1000;
  }
  return { width, height, data: out };
}

/** Box-filter downscale (area average). Exact for any source size. */
export function resizeArea(src: Gray, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  const sx = src.width / w;
  const sy = src.height / h;
  for (let y = 0; y < h; y++) {
    const y0 = y * sy;
    const y1 = y0 + sy;
    for (let x = 0; x < w; x++) {
      const x0 = x * sx;
      const x1 = x0 + sx;
      let sum = 0;
      let area = 0;
      for (let yy = Math.floor(y0); yy < Math.ceil(y1); yy++) {
        const wy = Math.min(yy + 1, y1) - Math.max(yy, y0);
        if (wy <= 0) continue;
        const row = yy * src.width;
        for (let xx = Math.floor(x0); xx < Math.ceil(x1); xx++) {
          const wx = Math.min(xx + 1, x1) - Math.max(xx, x0);
          if (wx <= 0) continue;
          sum += src.data[row + xx] * wx * wy;
          area += wx * wy;
        }
      }
      out[y * w + x] = area > 0 ? sum / area : 0;
    }
  }
  return out;
}

const N = 32;
let cosTable: Float64Array | null = null;
function dctCos(): Float64Array {
  if (cosTable) return cosTable;
  cosTable = new Float64Array(N * N);
  for (let k = 0; k < N; k++)
    for (let n = 0; n < N; n++) cosTable[k * N + n] = Math.cos((Math.PI / N) * (n + 0.5) * k);
  return cosTable;
}

/** pHash: 32x32 DCT-II, the 8x8 lowest frequencies, thresholded at their median (DC excluded). */
export function phash64(img: Gray): bigint {
  const px = resizeArea(img, N, N);
  const c = dctCos();
  // Separable DCT, but only the 8 lowest rows/cols are needed.
  const rows = new Float64Array(N * 8);
  for (let y = 0; y < N; y++)
    for (let k = 0; k < 8; k++) {
      let s = 0;
      for (let x = 0; x < N; x++) s += px[y * N + x] * c[k * N + x];
      rows[y * 8 + k] = s;
    }
  const coef = new Float64Array(64);
  for (let k2 = 0; k2 < 8; k2++)
    for (let k1 = 0; k1 < 8; k1++) {
      let s = 0;
      for (let y = 0; y < N; y++) s += rows[y * 8 + k1] * c[k2 * N + y];
      coef[k2 * 8 + k1] = s;
    }
  const sorted = Array.from(coef.subarray(1)).sort((a, b) => a - b);
  const median = (sorted[31] + sorted[32]) / 2;
  let h = 0n;
  for (let i = 0; i < 64; i++) h = (h << 1n) | (coef[i] > median ? 1n : 0n);
  return h;
}

/** dHash: 9x8 downscale, one bit per horizontal gradient sign. */
export function dhash64(img: Gray): bigint {
  const px = resizeArea(img, 9, 8);
  let h = 0n;
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) h = (h << 1n) | (px[y * 9 + x] < px[y * 9 + x + 1] ? 1n : 0n);
  return h;
}

/** Crop a grayscale buffer (integer rect, clamped). */
export function cropGray(img: Gray, x: number, y: number, w: number, h: number): Gray {
  x = Math.max(0, Math.floor(x));
  y = Math.max(0, Math.floor(y));
  w = Math.min(img.width - x, Math.floor(w));
  h = Math.min(img.height - y, Math.floor(h));
  const out = new Uint8Array(w * h);
  for (let r = 0; r < h; r++)
    for (let col = 0; col < w; col++) out[r * w + col] = img.data[(y + r) * img.width + x + col];
  return { width: w, height: h, data: out };
}

/**
 * Trim near-uniform borders (letterbox and pillarbox bars on video frames,
 * screenshot padding). Without this, two different clips on black bars hash
 * as near-identical. Rows/columns whose spread stays under `tol` are trimmed.
 */
export function trimUniformBorders(img: Gray, tol = 10): Gray {
  const { width: w, height: h, data } = img;
  const rowFlat = (y: number) => {
    let lo = 255, hi = 0;
    for (let x = 0; x < w; x += 2) { const v = data[y * w + x]; if (v < lo) lo = v; if (v > hi) hi = v; }
    return hi - lo <= tol;
  };
  const colFlat = (x: number, y0: number, y1: number) => {
    let lo = 255, hi = 0;
    for (let y = y0; y < y1; y += 2) { const v = data[y * w + x]; if (v < lo) lo = v; if (v > hi) hi = v; }
    return hi - lo <= tol;
  };
  let top = 0, bottom = h - 1;
  while (top < bottom && rowFlat(top)) top++;
  while (bottom > top && rowFlat(bottom)) bottom--;
  // Letterbox bars come in matched pairs. A flat band on one side only (a solid
  // caption banner, a sky) is content, so trim both sides by the smaller bar.
  const bar = Math.min(top, h - 1 - bottom);
  top = bar;
  bottom = h - 1 - bar;
  let left = 0, right = w - 1;
  while (left < right && colFlat(left, top, bottom + 1)) left++;
  while (right > left && colFlat(right, top, bottom + 1)) right--;
  const side = Math.min(left, w - 1 - right);
  left = side;
  right = w - 1 - side;
  const cw = right - left + 1, ch = bottom - top + 1;
  // Never trim a frame down to a sliver; a flat image stays as it is.
  if (cw < w * 0.2 || ch < h * 0.2 || (cw === w && ch === h)) return img;
  return cropGray(img, left, top, cw, ch);
}

/** Crop scales for the variant grid; independent per axis because phone crops change aspect. */
const VARIANT_SCALES = [1, 0.85, 0.7, 0.55];
const VARIANT_ANCHORS = [0, 0.5, 1];

/**
 * pHashes of the full frame plus a grid of crops (each axis scaled independently,
 * anchored at 9 positions). Stored for reference images so a cropped repost still
 * finds its source: a crop of the original lands close to one of these variants.
 */
export function cropVariantHashes(img: Gray): bigint[] {
  const out = [phash64(img)];
  for (const sx of VARIANT_SCALES)
    for (const sy of VARIANT_SCALES) {
      if (sx === 1 && sy === 1) continue;
      const w = img.width * sx;
      const h = img.height * sy;
      const dx = img.width - w;
      const dy = img.height - h;
      for (const fx of sx === 1 ? [0] : VARIANT_ANCHORS)
        for (const fy of sy === 1 ? [0] : VARIANT_ANCHORS) out.push(phash64(cropGray(img, dx * fx, dy * fy, w, h)));
    }
  return out;
}
