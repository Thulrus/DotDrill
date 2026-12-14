import { describe, expect, it } from 'vitest';
import { createDetectorState, detectFrame, setRoi, DEFAULT_DETECTOR, type DetectorSettings, type Frame } from '../src/vision/detector';
import { getTarget } from '../src/targets';
import { compose, defaultPose, renderBase, rng, type Dot, type Patch } from './helpers/synth';

const W = 640, H = 360;
const t = getTarget('letter-rings');
const base = renderBase({ width: W, height: H, target: t, H: defaultPose(t, W, H, 0.5), light: 200, ss: 2 });

function warmed(settings: DetectorSettings = DEFAULT_DETECTOR, seed = 1) {
  const s = createDetectorState(W, H);
  const rand = rng(seed);
  let tt = 0;
  for (let i = 0; i < 20; i++) detectFrame(s, compose(base, W, H, (tt += 16.7), { noise: 4, rand }), settings);
  const next = (o: { dots?: Dot[]; patches?: Patch[]; gain?: number } = {}): ReturnType<typeof detectFrame> =>
    detectFrame(s, compose(base, W, H, (tt += 16.7), { noise: 4, rand, ...o }), settings);
  return { s, next };
}

describe('flash detector', () => {
  it('finds a red dot with a saturated centre and locates it to a fraction of a pixel', () => {
    const { next } = warmed();
    const r = next({ dots: [{ x: 300.3, y: 170.7, amp: 900, sigma: 1.8 }] });
    expect(r.blobs).toHaveLength(1);
    expect(Math.abs(r.blobs[0].x - 300.3)).toBeLessThan(0.4);
    expect(Math.abs(r.blobs[0].y - 170.7)).toBeLessThan(0.4);
  });

  it('finds a dim, small red dot at default sensitivity', () => {
    const { next } = warmed();
    expect(next({ dots: [{ x: 250, y: 120, amp: 150, sigma: 1.0 }] }).blobs).toHaveLength(1);
  });

  it('stays quiet on noise alone', () => {
    const { next } = warmed(DEFAULT_DETECTOR, 9);
    let n = 0;
    for (let i = 0; i < 300; i++) n += next().blobs.length;
    expect(n).toBe(0);
  });

  it('ignores a hand or shadow moving across the target', () => {
    const { next } = warmed();
    let n = 0;
    for (let i = 0; i < 30; i++) {
      n += next({ patches: [{ x: 100 + i * 12, y: 200, rx: 60, ry: 35, rgb: [180, 120, 100] }] }).blobs.length;
      n += next({ patches: [{ x: 100 + i * 12, y: 120, rx: 50, ry: 50, rgb: [40, 40, 45], alpha: 0.5 }] }).blobs.length;
    }
    expect(n).toBe(0);
  });

  it('ignores a white flashlight spot and a large red glow', () => {
    const { next } = warmed();
    expect(next({ patches: [{ x: 300, y: 200, rx: 6, ry: 6, rgb: [255, 255, 255] }] }).blobs).toHaveLength(0);
    expect(next({ patches: [{ x: 300, y: 200, rx: 40, ry: 30, rgb: [255, 60, 60] }] }).blobs).toHaveLength(0);
  });

  it('treats a global brightness jump as a lighting change, not a hit', () => {
    const { next } = warmed();
    const r = next({ gain: 0.7, dots: [{ x: 300, y: 170 }] });
    expect(r.lightingChange).toBe(true);
    expect(r.blobs).toHaveLength(0);
    for (let i = 0; i < 10; i++) next({ gain: 0.7 });
    expect(next({ gain: 0.7, dots: [{ x: 300, y: 170 }] }).blobs).toHaveLength(1);
  });

  it('accepts a small saturated white dot (colour lost to chroma subsampling)', () => {
    const { next } = warmed();
    expect(next({ dots: [{ x: 320, y: 160, amp: 900, sigma: 1.4, color: 'white' }] }).blobs).toHaveLength(1);
  });

  it('finds a close laser bloomed into a wide pink disc with a white centre, as a phone camera records it', () => {
    const { next } = warmed();
    // About 2700 px lit: a laser at a few metres in a real 478 px wide clip lit 4000-6000 px.
    const r = next({ dots: [{ x: 300.5, y: 180.5, amp: 3000, sigma: 10 }] });
    expect(r.lightingChange).toBe(false);
    expect(r.blobs).toHaveLength(1);
    expect(r.blobs[0].area).toBeGreaterThan(1000);
    expect(Math.hypot(r.blobs[0].x - 300.5, r.blobs[0].y - 180.5)).toBeLessThan(1);
  });

  it('ignores a white pushpin that the picture drifts across (hand-held phone)', () => {
    const s = createDetectorState(W, H);
    const rand = rng(5);
    let n = 0;
    for (let i = 0; i < 200; i++) {
      // Drifts 0.25 px a frame, as a hand-held phone does, for 50 px in all.
      const pin = { x: 280 + i * 0.25, y: 150 + i * 0.1, rx: 4, ry: 4, rgb: [252, 252, 250] as [number, number, number] };
      const r = detectFrame(s, compose(base, W, H, i * 33.3, { noise: 3, rand, patches: [pin] }), DEFAULT_DETECTOR);
      if (i > 10) n += r.blobs.length;
    }
    expect(n).toBe(0);
  });

  it('stays quiet for a minute of per-channel sensor noise and light flicker', () => {
    const s = createDetectorState(W, H);
    const rand = rng(77);
    let n = 0;
    for (let i = 0; i < 1800; i++) {
      const gain = 1 + 0.015 * Math.sin(i * 0.7); // mains flicker beating with the frame rate
      n += detectFrame(s, compose(base, W, H, i * 33.3, { noise: 3, chromaNoise: 5, gain, rand }), DEFAULT_DETECTOR).blobs.length;
    }
    expect(n).toBe(0);
  });

  it('detects a green laser only in green mode', () => {
    const red = warmed({ ...DEFAULT_DETECTOR, laser: 'red' });
    const green = warmed({ ...DEFAULT_DETECTOR, laser: 'green' });
    const dot = { x: 280, y: 150, amp: 500, sigma: 1.5, color: 'green' as const };
    expect(green.next({ dots: [dot] }).blobs).toHaveLength(1);
    expect(red.next({ dots: [dot] }).blobs).toHaveLength(0);
  });

  it('only looks inside the region of interest', () => {
    const { s, next } = warmed();
    setRoi(s, [{ x: 200, y: 50 }, { x: 440, y: 50 }, { x: 440, y: 310 }, { x: 200, y: 310 }]);
    for (let i = 0; i < 6; i++) next();
    expect(next({ dots: [{ x: 100, y: 100 }] }).blobs).toHaveLength(0);
    for (let i = 0; i < 6; i++) next();
    expect(next({ dots: [{ x: 300, y: 100 }] }).blobs).toHaveLength(1);
  });

  it('is deterministic for the same frames and settings', () => {
    const frames: Frame[] = [];
    const rand = rng(42);
    for (let i = 0; i < 30; i++) frames.push(compose(base, W, H, i * 16.7, { noise: 4, rand, dots: i === 20 ? [{ x: 333.3, y: 111.1 }] : [] }));
    const runOnce = () => { const s = createDetectorState(W, H); return frames.map((f) => detectFrame(s, f, DEFAULT_DETECTOR).blobs); };
    expect(runOnce()).toEqual(runOnce());
  });
});
