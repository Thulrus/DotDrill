import type { Pt } from '../targets';

/** 3x3 matrix, row-major. Maps [x, y, 1] to [X, Y, W]. */
export type Mat3 = number[];

export function applyH(H: Mat3, p: Pt): Pt {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  return { x: (H[0] * p.x + H[1] * p.y + H[2]) / w, y: (H[3] * p.x + H[4] * p.y + H[5]) / w };
}

export function multiply(A: Mat3, B: Mat3): Mat3 {
  const C = new Array(9).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) C[r * 3 + c] += A[r * 3 + k] * B[k * 3 + c];
  return C;
}

export function invert(H: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const inv = [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d];
  return inv.map((v) => v / det);
}

export function scale(sx: number, sy: number): Mat3 {
  return [sx, 0, 0, 0, sy, 0, 0, 0, 1];
}

/** Similarity transform that moves the points' centroid to the origin and their mean distance to sqrt(2). */
function normalizer(pts: Pt[]): Mat3 {
  const n = pts.length;
  const cx = pts.reduce((s, p) => s + p.x, 0) / n;
  const cy = pts.reduce((s, p) => s + p.y, 0) / n;
  const d = pts.reduce((s, p) => s + Math.hypot(p.x - cx, p.y - cy), 0) / n || 1;
  const k = Math.SQRT2 / d;
  return [k, 0, -k * cx, 0, k, -k * cy, 0, 0, 1];
}

/** Solves the n x n system M x = v in place by Gaussian elimination with partial pivoting. */
function solve(M: number[][], v: number[]): number[] | null {
  const n = v.length;
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-12) return null;
    [M[col], M[piv]] = [M[piv], M[col]];
    [v[col], v[piv]] = [v[piv], v[col]];
    for (let r = col + 1; r < n; r++) {
      const f = M[r][col] / M[col][col];
      if (f === 0) continue;
      for (let c = col; c < n; c++) M[r][c] -= f * M[col][c];
      v[r] -= f * v[col];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = v[r];
    for (let c = r + 1; c < n; c++) s -= M[r][c] * x[c];
    x[r] = s / M[r][r];
  }
  return x;
}

/**
 * Least-squares homography mapping each src[i] to dst[i] (normalized DLT with h33 = 1).
 * Needs at least 4 point pairs, no three of them collinear. Returns null when degenerate.
 */
export function computeHomography(src: Pt[], dst: Pt[]): Mat3 | null {
  if (src.length !== dst.length || src.length < 4) return null;
  const Ts = normalizer(src), Td = normalizer(dst);
  const s = src.map((p) => applyH(Ts, p)), d = dst.map((p) => applyH(Td, p));
  const AtA = Array.from({ length: 8 }, () => new Array(8).fill(0));
  const Atb = new Array(8).fill(0);
  const addRow = (row: number[], b: number) => {
    for (let i = 0; i < 8; i++) {
      Atb[i] += row[i] * b;
      for (let j = 0; j < 8; j++) AtA[i][j] += row[i] * row[j];
    }
  };
  for (let i = 0; i < s.length; i++) {
    const { x, y } = s[i], { x: X, y: Y } = d[i];
    addRow([x, y, 1, 0, 0, 0, -x * X, -y * X], X);
    addRow([0, 0, 0, x, y, 1, -x * Y, -y * Y], Y);
  }
  const h = solve(AtA, Atb);
  if (!h || h.some((v) => !Number.isFinite(v))) return null;
  const Hn = [...h, 1];
  const TdInv = invert(Td);
  if (!TdInv) return null;
  const H = multiply(TdInv, multiply(Hn, Ts));
  const k = H[8];
  if (Math.abs(k) < 1e-12) return null;
  return H.map((v) => v / k);
}

/** Root-mean-square distance between applyH(H, src[i]) and dst[i]. */
export function reprojectionError(H: Mat3, src: Pt[], dst: Pt[]): number {
  let s = 0;
  for (let i = 0; i < src.length; i++) {
    const p = applyH(H, src[i]);
    s += (p.x - dst[i].x) ** 2 + (p.y - dst[i].y) ** 2;
  }
  return Math.sqrt(s / src.length);
}
