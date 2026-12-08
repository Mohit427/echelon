/** Symmetric int8 quantisation with one global scale. Error is under 0.4% of the max magnitude. */
export function quantizeInt8(v: Float32Array): { data: Int8Array; scale: number } {
  let max = 0;
  for (let i = 0; i < v.length; i++) max = Math.max(max, Math.abs(v[i]));
  const scale = max / 127 || 1;
  const data = new Int8Array(v.length);
  for (let i = 0; i < v.length; i++) data[i] = Math.round(v[i] / scale);
  return { data, scale };
}

/** Dequantise row `row` of an N x dim int8 matrix and re-normalise it to unit length. */
export function dequantizeRow(data: Int8Array, row: number, dim: number, scale: number): Float32Array {
  const out = new Float32Array(dim);
  let n = 0;
  for (let i = 0; i < dim; i++) {
    out[i] = data[row * dim + i] * scale;
    n += out[i] * out[i];
  }
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < dim; i++) out[i] /= n;
  return out;
}
