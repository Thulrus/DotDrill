/** Synthetic camera frames for tests: a printed target seen in perspective, plus laser dots and distractions. */
import { AR } from '../../src/vendor/aruco.js';
import { MARKER_DICTIONARY, type Pt, type TargetDef } from '../../src/targets';
import { applyH, computeHomography, invert, type Mat3 } from '../../src/vision/homography';
import type { Frame } from '../../src/vision/detector';

const dict = new AR.Dictionary(MARKER_DICTIONARY);

/** Page reflectance at a point: 1 = white paper, 0 = black ink. */
export function pageInk(t: TargetDef, p: Pt): number {
  if (p.x < 0 || p.y < 0 || p.x > t.paper.width || p.y > t.paper.height) return -1;
  for (const m of t.markers) {
    if (p.x >= m.x && p.x < m.x + m.size && p.y >= m.y && p.y < m.y + m.size) {
      const cells = dict.markSize; // 8 for 6x6 data bits + border
      const cx = Math.floor(((p.x - m.x) / m.size) * cells), cy = Math.floor(((p.y - m.y) / m.size) * cells);
      if (cx === 0 || cy === 0 || cx === cells - 1 || cy === cells - 1) return 0;
      const bits = dict.codeList[m.id];
      return bits[(cy - 1) * (cells - 2) + (cx - 1)] === '1' ? 1 : 0;
    }
  }
  const r = Math.hypot(p.x - t.aim.x, p.y - t.aim.y);
  for (const ring of t.rings ?? []) if (Math.abs(r - ring.r) < 0.4) return 0.25;
  if (r < 1.5) return 0;
  return 1;
}

/** Homography placing the page in a width x height frame: corners at the given image points (TL, TR, BR, BL). */
export function poseFromCorners(t: TargetDef, corners: Pt[]): Mat3 {
  const page = [{ x: 0, y: 0 }, { x: t.paper.width, y: 0 }, { x: t.paper.width, y: t.paper.height }, { x: 0, y: t.paper.height }];
  return computeHomography(page, corners)!;
}

/** A typical pose: page fills most of the frame height, tilted and slightly rotated. */
export function defaultPose(t: TargetDef, w: number, h: number, skew = 1): Mat3 {
  const cx = w / 2, cy = h / 2, ph = h * 0.92, pw = ph * (t.paper.width / t.paper.height);
  return poseFromCorners(t, [
    { x: cx - pw / 2 + 18 * skew, y: cy - ph / 2 + 6 * skew },
    { x: cx + pw / 2 - 8 * skew, y: cy - ph / 2 + 14 * skew },
    { x: cx + pw / 2 + 4 * skew, y: cy + ph / 2 - 4 * skew },
    { x: cx - pw / 2 - 10 * skew, y: cy + ph / 2 - 2 * skew },
  ]);
}

export interface SceneOpts { width: number; height: number; target: TargetDef; H: Mat3; light?: number; ss?: number }

/** Renders the static scene (paper on a grey wall) with ss x ss supersampling. Returns RGBA bytes. */
export function renderBase(o: SceneOpts): Uint8ClampedArray {
  const { width: W, height: Ht, target, H } = o;
  const light = o.light ?? 200, ss = o.ss ?? 3;
  const Hinv = invert(H)!;
  const out = new Uint8ClampedArray(W * Ht * 4);
  for (let y = 0; y < Ht; y++) for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const p = applyH(Hinv, { x: x + (i + 0.5) / ss, y: y + (j + 0.5) / ss });
      const ink = pageInk(target, p);
      acc += ink < 0 ? 0.45 : 0.12 + 0.88 * ink;
    }
    const v = (acc / (ss * ss)) * light;
    const k = (y * W + x) * 4;
    out[k] = v; out[k + 1] = v * 0.98; out[k + 2] = v * 0.93; out[k + 3] = 255;
  }
  return out;
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Dot { x: number; y: number; amp?: number; sigma?: number; color?: 'red' | 'green' | 'white' }
export interface Patch { x: number; y: number; rx: number; ry: number; rgb: [number, number, number]; alpha?: number }

export function compose(base: Uint8ClampedArray, W: number, H: number, t: number, opts: { dots?: Dot[]; patches?: Patch[]; noise?: number; chromaNoise?: number; gain?: number; rand?: () => number } = {}): Frame {
  const data = new Uint8ClampedArray(base.length);
  const gain = opts.gain ?? 1, noise = opts.noise ?? 0, rand = opts.rand ?? Math.random;
  for (let i = 0; i < base.length; i += 4) {
    const n = noise ? (rand() - 0.5) * 2 * noise : 0;
    const cn = opts.chromaNoise ?? 0;
    const c = cn ? [(rand() - 0.5) * 2 * cn, (rand() - 0.5) * 2 * cn, (rand() - 0.5) * 2 * cn] : [0, 0, 0];
    data[i] = base[i] * gain + n + c[0]; data[i + 1] = base[i + 1] * gain + n + c[1]; data[i + 2] = base[i + 2] * gain + n + c[2]; data[i + 3] = 255;
  }
  for (const p of opts.patches ?? []) {
    const a = p.alpha ?? 1;
    for (let y = Math.max(0, Math.floor(p.y - p.ry)); y < Math.min(H, p.y + p.ry); y++)
      for (let x = Math.max(0, Math.floor(p.x - p.rx)); x < Math.min(W, p.x + p.rx); x++) {
        if (((x - p.x) / p.rx) ** 2 + ((y - p.y) / p.ry) ** 2 > 1) continue;
        const k = (y * W + x) * 4;
        for (let c = 0; c < 3; c++) data[k + c] = data[k + c] * (1 - a) + p.rgb[c] * a;
      }
  }
  for (const d of opts.dots ?? []) {
    const amp = d.amp ?? 700, s = d.sigma ?? 1.6, green = d.color === 'green';
    const R = Math.ceil(s * 4);
    for (let y = Math.max(0, Math.floor(d.y - R)); y < Math.min(H, d.y + R); y++)
      for (let x = Math.max(0, Math.floor(d.x - R)); x < Math.min(W, d.x + R); x++) {
        const r2 = (x + 0.5 - d.x) ** 2 + (y + 0.5 - d.y) ** 2;
        const I = amp * Math.exp(-r2 / (2 * s * s));
        const k = (y * W + x) * 4;
        if (d.color === 'white') { data[k] += I; data[k + 1] += I; data[k + 2] += I; }
        else if (green) { data[k] += I * 0.3; data[k + 1] += I; data[k + 2] += I * 0.35; }
        else { data[k] += I; data[k + 1] += I * 0.3; data[k + 2] += I * 0.28; }
      }
  }
  return { width: W, height: H, data, t };
}

/** Box-downscales RGBA by an integer factor. */
export function downscale(f: Frame, k: number): Frame {
  const W = Math.floor(f.width / k), H = Math.floor(f.height / k);
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) {
    let s = 0;
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += f.data[((y * k + j) * f.width + x * k + i) * 4 + c];
    out[(y * W + x) * 4 + c] = s / (k * k);
  }
  return { width: W, height: H, data: out, t: f.t };
}
