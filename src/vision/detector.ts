/**
 * Laser flash detector. Deterministic: its output depends only on the frames fed to it and the settings,
 * so recorded clips can be replayed through it. No DOM or camera access here.
 *
 * Per pixel it tracks a slowly updating background of the laser's colour channel (L) and of a chroma
 * score (C = laser channel minus the mean of the other two). A pixel is "hot" when L rises well above
 * the background and either the chroma rises too (coloured dot or fringe) or L is saturated (the white
 * centre a camera makes of a bright dot). Hot pixels are grouped into 8-connected blobs, and only small,
 * compact blobs with some laser colour are kept.
 */
import type { Pt } from '../targets';

export type LaserColor = 'red' | 'green';

export interface DetectorSettings {
  laser: LaserColor;
  /** 0 (strict) to 100 (sensitive). */
  sensitivity: number;
  /** Smallest blob kept, in processed pixels. */
  minArea: number;
  /** Largest blob kept, as a fraction of the frame's pixel count. */
  maxAreaFrac: number;
  /** Keep only blobs that include at least one pixel with a clear rise in laser colour. */
  requireColor: boolean;
}

export const DEFAULT_DETECTOR: DetectorSettings = {
  laser: 'red',
  sensitivity: 50,
  minArea: 2,
  // A phone camera blooms a laser dot into a disc: about 1.5% of the frame in a real clip, halo included.
  maxAreaFrac: 0.03,
  requireColor: true,
};

export interface Frame {
  width: number;
  height: number;
  /** RGBA bytes, row-major. */
  data: Uint8ClampedArray | Uint8Array;
  /** Capture time in ms. Any monotonic clock. */
  t: number;
}

export interface Blob {
  /** Intensity-weighted centroid in frame pixels (pixel centres at +0.5). */
  x: number;
  y: number;
  area: number;
  /** Sum of the brightness rise over the blob. */
  energy: number;
  peak: number;
  w: number;
  h: number;
  colorPx: number;
}

export interface DetectResult {
  blobs: Blob[];
  /** Blobs rejected for size, shape or colour. */
  rejected: number;
  /** Why the largest few blobs were rejected (diagnostics). */
  rejects: { x: number; y: number; area: number; reason: RejectReason }[];
  /** Too many pixels changed at once (lights switched, camera re-exposed): background was reset. */
  lightingChange: boolean;
  hotPixels: number;
  /** Mean laser-channel level over the detection area, 0-255. Near 255 leaves no headroom for the dot. */
  meanLevel: number;
}

export type RejectReason = 'small' | 'large' | 'colour' | 'shape' | 'motion' | 'contrast';

export interface DetectorState {
  width: number;
  height: number;
  bgL: Float32Array;
  bgC: Float32Array;
  /** Laser channel and chroma of the previous frame, for the motion test. */
  prevL: Float32Array;
  prevC: Float32Array;
  curL: Float32Array;
  curC: Float32Array;
  hot: Uint8Array;
  /** When each pixel became hot (frame time, ms), or NaN while it is not hot. */
  hotSince: Float64Array;
  weight: Float32Array;
  hotList: Int32Array;
  queue: Int32Array;
  /**
   * Whether each pixel of last frame's blobs was new light (1) or light already there (2), 0 elsewhere.
   * A blob that overlaps last frame's blob inherits its verdict, so novelty is judged once, when a light appears.
   */
  lineage: Uint8Array;
  lineageNext: Uint8Array;
  /** Pixels being labelled this frame, and those labelled in lineage (lineageCount of them). */
  lineageList: Int32Array;
  lineageListPrev: Int32Array;
  lineageCount: number;
  mask: Uint8Array | null;
  maskCount: number;
  box: { x0: number; y0: number; x1: number; y1: number };
  /** Frames left before detection starts; while > 0 the background is being (re)learned. */
  warm: number;
  initialised: boolean;
}

const WARM_FRAMES = 4;
/**
 * A blob larger than this fraction of the frame is a bloomed dot: a laser that close or bright clips the
 * camera to white at its centre (about a tenth of the blob in a real clip). A large red area without a white
 * core is a red object, skin or a glow, not a laser.
 */
const BLOOM_FRAC = 0.002;
const BG_ALPHA = 0.05;
const BG_ALPHA_HOT = 0.01;
/**
 * A pixel hot this long (ms) is no flash: it is learned at the normal rate. Longer than the longest shot
 * (ShotMerger maxDurationMs), so a laser held on still reads as one long light and is ignored as such.
 */
const HOT_HOLD_MS = 1500;

export function createDetectorState(width: number, height: number): DetectorState {
  const n = width * height;
  return {
    width, height,
    bgL: new Float32Array(n), bgC: new Float32Array(n),
    prevL: new Float32Array(n), prevC: new Float32Array(n), curL: new Float32Array(n), curC: new Float32Array(n),
    hot: new Uint8Array(n), hotSince: new Float64Array(n).fill(NaN), weight: new Float32Array(n),
    hotList: new Int32Array(n), queue: new Int32Array(n),
    lineage: new Uint8Array(n), lineageNext: new Uint8Array(n), lineageList: new Int32Array(n), lineageListPrev: new Int32Array(n), lineageCount: 0,
    mask: null, maskCount: n,
    box: { x0: 0, y0: 0, x1: width, y1: height },
    warm: WARM_FRAMES, initialised: false,
  };
}

/** Restricts detection to a polygon in frame pixels, minus any holes (null = whole frame). */
export function setRoi(s: DetectorState, poly: Pt[] | null, holes: Pt[][] = []): void {
  if (!poly) {
    s.mask = null; s.maskCount = s.width * s.height;
    s.box = { x0: 0, y0: 0, x1: s.width, y1: s.height };
    return;
  }
  const mask = s.mask ?? new Uint8Array(s.width * s.height);
  mask.fill(0);
  fillPolygon(mask, s.width, s.height, poly, 1);
  for (const h of holes) fillPolygon(mask, s.width, s.height, h, 0);
  const x0 = Math.max(0, Math.floor(Math.min(...poly.map((p) => p.x))));
  const x1 = Math.min(s.width, Math.ceil(Math.max(...poly.map((p) => p.x))));
  const y0 = Math.max(0, Math.floor(Math.min(...poly.map((p) => p.y))));
  const y1 = Math.min(s.height, Math.ceil(Math.max(...poly.map((p) => p.y))));
  let count = 0;
  for (let i = 0; i < mask.length; i++) count += mask[i];
  s.mask = mask; s.maskCount = Math.max(1, count);
  s.box = { x0, y0, x1: Math.max(x0, x1), y1: Math.max(y0, y1) };
}

/** Scanline fill: sets mask pixels whose centres are inside the polygon to value. */
function fillPolygon(mask: Uint8Array, W: number, H: number, poly: Pt[], value: number): void {
  const y0 = Math.max(0, Math.floor(Math.min(...poly.map((p) => p.y))));
  const y1 = Math.min(H, Math.ceil(Math.max(...poly.map((p) => p.y))));
  for (let y = y0; y < y1; y++) {
    const py = y + 0.5;
    const xs: number[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if ((a.y <= py && b.y > py) || (b.y <= py && a.y > py)) xs.push(a.x + ((py - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.ceil(xs[k] - 0.5)), xb = Math.min(W, Math.floor(xs[k + 1] - 0.5) + 1);
      for (let x = xa; x < xb; x++) mask[y * W + x] = value;
    }
  }
}

export function resetBackground(s: DetectorState): void {
  s.warm = WARM_FRAMES;
  s.initialised = false;
}

export function thresholds(st: DetectorSettings): { thrL: number; thrC: number } {
  const k = Math.min(100, Math.max(0, st.sensitivity)) / 100;
  return { thrL: 90 + (18 - 90) * k, thrC: 70 + (12 - 70) * k };
}

export function detectFrame(s: DetectorState, f: Frame, st: DetectorSettings): DetectResult {
  if (f.width !== s.width || f.height !== s.height) throw new Error(`frame ${f.width}x${f.height} does not match detector ${s.width}x${s.height}`);
  const { thrL, thrC } = thresholds(st);
  const d = f.data, W = s.width, mask = s.mask;
  const { x0, y0, x1, y1 } = s.box;
  const red = st.laser === 'red';
  const bgL = s.bgL, bgC = s.bgC, hot = s.hot, weight = s.weight, hotList = s.hotList, curL = s.curL, curC = s.curC;

  if (!s.initialised) {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = y * W + x, p = i * 4;
      const r = d[p], g = d[p + 1], b = d[p + 2];
      bgL[i] = s.prevL[i] = red ? r : g;
      bgC[i] = s.prevC[i] = red ? r - (g + b) / 2 : g - (r + b) / 2;
    }
    s.hotSince.fill(NaN);
    s.lineage.fill(0); s.lineageCount = 0;
    s.initialised = true;
    s.warm = Math.max(0, s.warm - 1);
    return { blobs: [], rejected: 0, rejects: [], lightingChange: false, hotPixels: 0, meanLevel: 0 };
  }

  const learning = s.warm > 0;
  const limG = thrL * 0.5;
  let nHot = 0, nChanged = 0, sumL = 0, nPix = 0;
  for (let y = y0; y < y1; y++) {
    let i = y * W + x0;
    for (let x = x0; x < x1; x++, i++) {
      if (mask && !mask[i]) continue;
      nPix++;
      const p = i * 4;
      const r = d[p], g = d[p + 1], b = d[p + 2];
      const L = red ? r : g;
      const C = red ? r - (g + b) / 2 : g - (r + b) / 2;
      curL[i] = L; curC[i] = C;
      const bl = bgL[i];
      const dL = L - bl, dC = C - bgC[i];
      if (dL > limG || dL < -limG) nChanged++;
      // Near-white paper leaves little headroom above the background: scale the rise needed to what is left.
      const tL = Math.min(thrL, Math.max(10, (255 - bl) * 0.6));
      const isHot = !learning && ((dL > tL && (dC > thrC * 0.5 || L >= 245)) || (dC > thrC * 1.6 && dL > tL * 0.4));
      sumL += L;
      if (isHot) {
        // 2: shows laser colour. 4: saturated (after 4:2:0 chroma subsampling a bright dot can be pure white).
        hot[i] = dC > thrC * 0.6 ? 2 : L >= 250 ? 4 : 1;
        weight[i] = dL;
        hotList[nHot++] = i;
        // Learned slowly so a flash is not absorbed, unless it has stayed: a static object the image drifted onto.
        const since = s.hotSince[i];
        if (Number.isNaN(since)) s.hotSince[i] = f.t;
        const a = f.t - since > HOT_HOLD_MS ? BG_ALPHA : BG_ALPHA_HOT;
        bgL[i] += a * dL; bgC[i] += a * dC;
      } else {
        s.hotSince[i] = NaN;
        bgL[i] += BG_ALPHA * dL; bgC[i] += BG_ALPHA * dC;
      }
    }
  }
  const meanLevel = nPix ? sumL / nPix : 0;
  if (learning) { swapPrev(s); s.warm--; return { blobs: [], rejected: 0, rejects: [], lightingChange: false, hotPixels: 0, meanLevel }; }

  // A big simultaneous change is lighting or exposure, not a laser: relearn the background. A close laser's
  // halo can light several percent of the target, so the hot-pixel limit is well above the largest dot.
  if (nHot > Math.max(60, s.maskCount * 0.25, s.width * s.height * st.maxAreaFrac * 2) || nChanged > s.maskCount * 0.3) {
    for (let k = 0; k < nHot; k++) hot[hotList[k]] = 0;
    swapPrev(s);
    resetBackground(s);
    return { blobs: [], rejected: 0, rejects: [], lightingChange: true, hotPixels: nHot, meanLevel };
  }

  const blobs: Blob[] = [];
  const rejects: DetectResult['rejects'] = [];
  let rejected = 0;
  const maxArea = Math.max(st.minArea, st.maxAreaFrac * s.width * s.height);
  const q = s.queue, H = s.height;
  let nLin = 0;
  for (let k = 0; k < nHot; k++) {
    const seed = hotList[k];
    if (hot[seed] === 0 || hot[seed] === 3) continue;
    let satPx = hot[seed] === 4 ? 1 : 0;
    let head = 0, tail = 0;
    q[tail++] = seed;
    let area = 0, sw = 0, swx = 0, swy = 0, peak = 0, colorPx = 0, peakL = 0, peakC = -255, corePx = 0, inherited = 0;
    let bx0 = W, by0 = H, bx1 = -1, by1 = -1;
    if (hot[seed] === 2) colorPx++;
    hot[seed] = 3;
    while (head < tail) {
      const i = q[head++];
      const x = i % W, y = (i - x) / W;
      const w = weight[i];
      area++; sw += w; swx += w * (x + 0.5); swy += w * (y + 0.5);
      if (w > peak) peak = w;
      if (curL[i] > peakL) peakL = curL[i];
      if (curC[i] > peakC) peakC = curC[i];
      const lin = s.lineage[i];
      if (lin === 1 || (lin === 2 && inherited === 0)) inherited = lin;
      const p = i * 4;
      if (red ? d[p] >= 250 && d[p + 1] >= 200 && d[p + 2] >= 200 : d[p + 1] >= 250 && d[p] >= 200 && d[p + 2] >= 200) corePx++;
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= W) continue;
          const j = yy * W + xx;
          const hj = hot[j];
          if (hj === 1 || hj === 2 || hj === 4) {
            if (hj === 2) colorPx++;
            else if (hj === 4) satPx++;
            hot[j] = 3;
            q[tail++] = j;
          }
        }
      }
    }
    const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;
    const aspect = Math.max(bw, bh) / Math.min(bw, bh);
    const fill = area / (bw * bh);
    const isNew = inherited ? inherited === 1 : isNewLight(s, bx0, by0, bx1, by1, thrL, thrC, peakL, peakC, colorPx === 0);
    for (let k2 = 0; k2 < tail; k2++) { s.lineageNext[q[k2]] = isNew ? 1 : 2; s.lineageList[nLin++] = q[k2]; }
    const reason: RejectReason | null = area < st.minArea ? 'small' : area > maxArea ? 'large' : st.requireColor && colorPx === 0 && satPx === 0 ? 'colour' :
      area >= 6 && (aspect > 3 || fill < 0.3) ? 'shape' :
      // A dot with no visible colour (saturated white) must be small, and must not have the other colour's fringe.
      colorPx === 0 && area > Math.max(12, W * H * BLOOM_FRAC * 0.15) ? 'large' :
      area > W * H * BLOOM_FRAC && corePx < area * 0.02 ? 'colour' :
      !isNew ? 'motion' :
      isolation(s, d, red, bx0, by0, bx1, by1, area, thrL, thrC, peakL, colorPx === 0);
    if (!reason) blobs.push({ x: swx / sw, y: swy / sw, area, energy: sw, peak, w: bw, h: bh, colorPx });
    else {
      rejected++;
      if (area >= 2 && rejects.length < 6) rejects.push({ x: swx / sw, y: swy / sw, area, reason });
    }
  }
  for (let k = 0; k < nHot; k++) hot[hotList[k]] = 0;
  // This frame's verdicts become the lineage for the next frame (lineageList holds this frame's pixels only).
  for (let k = 0; k < s.lineageCount; k++) s.lineage[s.lineageListPrev[k]] = 0;
  [s.lineage, s.lineageNext] = [s.lineageNext, s.lineage];
  [s.lineageList, s.lineageListPrev] = [s.lineageListPrev, s.lineageList];
  s.lineageCount = nLin;
  swapPrev(s);
  blobs.sort((a, b) => b.energy - a.energy);
  return { blobs: blobs.slice(0, 8), rejected, rejects, lightingChange: false, hotPixels: nHot, meanLevel };
}

function swapPrev(s: DetectorState): void {
  [s.prevL, s.curL] = [s.curL, s.prevL];
  [s.prevC, s.curC] = [s.curC, s.prevC];
}

/**
 * Is a blob that has just appeared new light? A laser dot is brighter or redder than anything near it, both in
 * the background and in the previous frame. A static bright or red object (a white pushpin, a red label) that
 * the picture has drifted across, as it does all the time with a hand-held phone, is not: its light was close
 * by a frame ago. Judged once per blob; later frames inherit the verdict through the lineage map.
 */
function isNewLight(s: DetectorState, bx0: number, by0: number, bx1: number, by1: number,
  thrL: number, thrC: number, peakL: number, peakC: number, noColour: boolean): boolean {
  const W = s.width, H = s.height, bgL = s.bgL, bgC = s.bgC, prevL = s.prevL, prevC = s.prevC;
  const r = Math.max(4, Math.ceil(W * 0.015));
  const x0 = Math.max(0, bx0 - r), x1 = Math.min(W - 1, bx1 + r), y0 = Math.max(0, by0 - r), y1 = Math.min(H - 1, by1 + r);
  let bgMaxL = 0, bgMaxC = -255, pMaxL = 0, pMaxC = -255;
  for (let y = y0; y <= y1; y++) for (let i = y * W + x0, e = y * W + x1; i <= e; i++) {
    if (s.mask && !s.mask[i]) continue;
    if (bgL[i] > bgMaxL) bgMaxL = bgL[i];
    if (bgC[i] > bgMaxC) bgMaxC = bgC[i];
    if (prevL[i] > pMaxL) pMaxL = prevL[i];
    if (prevC[i] > pMaxC) pMaxC = prevC[i];
  }
  // Against the background: a white dot with no laser colour could be any bright thing, so it must stand well clear.
  const bgBrighter = peakL - bgMaxL > (noColour ? Math.max(20, thrL * 0.4) : Math.max(8, Math.min(thrL * 0.4, (255 - bgMaxL) * 0.5)));
  const bgRedder = !noColour && peakC - bgMaxC > thrC * 0.5;
  // Against the previous frame, with smaller margins: a flash's first frame can follow a dimly lit one.
  const pBrighter = peakL - pMaxL > (noColour ? Math.max(10, thrL * 0.2) : Math.max(6, Math.min(thrL * 0.2, (255 - pMaxL) * 0.5)));
  const pRedder = !noColour && peakC - pMaxC > thrC * 0.25;
  return (bgBrighter || bgRedder) && (pBrighter || pRedder);
}

/**
 * Is the blob an isolated bright spot? A laser dot changes only its own pixels. A moving hand, sleeve or shadow changes a wide area around the
 * few pixels that happen to look like a dot (skin over black ink is "brighter and redder"). Counts pixels
 * in a margin around the blob's box that are hot or changed since the previous frame, and rejects the
 * blob when there are too many. Frame-to-frame change (not change from the background) is used so that a
 * background still recovering after a hand has left does not hide real shots.
 */
function isolation(s: DetectorState, d: Uint8ClampedArray | Uint8Array, red: boolean,
  bx0: number, by0: number, bx1: number, by1: number, area: number, thrL: number, thrC: number, peakL: number, noColour: boolean): RejectReason | null {
  const W = s.width, H = s.height, prevL = s.prevL, prevC = s.prevC, bgC = s.bgC;
  let minDC = 0, maxDC = 0;
  const m = Math.max(3, Math.ceil(Math.max(bx1 - bx0, by1 - by0) * 0.75) + 2);
  const x0 = Math.max(0, bx0 - m), x1 = Math.min(W - 1, bx1 + m), y0 = Math.max(0, by0 - m), y1 = Math.min(H - 1, by1 + m);
  const lim = Math.max(8, thrL * 0.5), limC = Math.max(8, thrC * 0.5);
  let changed = 0, total = 0, sumL = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (x >= bx0 && x <= bx1 && y >= by0 && y <= by1) continue;
    const i = y * W + x;
    if (s.mask && !s.mask[i]) continue;
    total++;
    const p = i * 4, r = d[p], g = d[p + 1], b = d[p + 2];
    const L = red ? r : g, C = red ? r - (g + b) / 2 : g - (r + b) / 2;
    sumL += L;
    const dC = C - bgC[i];
    if (dC < minDC) minDC = dC;
    if (dC > maxDC) maxDC = dC;
    if (s.hot[i] !== 0 || Math.abs(L - prevL[i]) > lim || Math.abs(C - prevC[i]) > limC) changed++;
  }
  if (changed > Math.max(3, area * 0.5, total * 0.08)) return 'motion';
  if (noColour && minDC < -thrC * 0.6 && maxDC < thrC * 0.6) return 'colour';
  // A dot is brighter than what surrounds it now. Skin over a ring line is no brighter than skin over paper.
  const meanL = total ? sumL / total : 0;
  return peakL - meanL > Math.max(6, Math.min(thrL * 0.4, (255 - meanL) * 0.4)) ? null : 'contrast';
}
