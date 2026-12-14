import { describe, expect, it } from 'vitest';
import { applyH, computeHomography, invert, reprojectionError } from '../src/vision/homography';
import { getTarget, markerCorners } from '../src/targets';
import { rng } from './helpers/synth';

const H0 = [1.8, 0.12, 140, -0.05, 1.75, 30, 0.0004, -0.0002, 1];

describe('homography', () => {
  it('recovers an exact projective map from 4 points', () => {
    const src = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 280 }, { x: 0, y: 280 }];
    const H = computeHomography(src, src.map((p) => applyH(H0, p)))!;
    for (const p of [{ x: 50, y: 60 }, { x: 107.95, y: 139.7 }, { x: 190, y: 10 }]) {
      const a = applyH(H, p), b = applyH(H0, p);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-6);
    }
  });

  it('fits all 16 marker corners in least squares and stays accurate with pixel noise', () => {
    const t = getTarget('letter-rings');
    const src = t.markers.flatMap(markerCorners);
    const r = rng(7);
    const dst = src.map((p) => { const q = applyH(H0, p); return { x: q.x + (r() - 0.5) * 1.0, y: q.y + (r() - 0.5) * 1.0 }; });
    const H = computeHomography(src, dst)!;
    expect(reprojectionError(H, src, dst)).toBeLessThan(0.6);
    const Hinv = invert(H)!;
    // Map image points back to page space: the error at the aim point and ring edges must be far below 3 mm.
    for (const p of [t.aim, { x: t.aim.x + 75, y: t.aim.y }, { x: t.aim.x, y: t.aim.y - 75 }]) {
      const back = applyH(Hinv, applyH(H0, p));
      expect(Math.hypot(back.x - p.x, back.y - p.y)).toBeLessThan(0.5);
    }
  });

  it('inverts', () => {
    const I = invert(H0)!;
    const p = { x: 33, y: 77 };
    const q = applyH(I, applyH(H0, p));
    expect(q.x).toBeCloseTo(33, 9);
    expect(q.y).toBeCloseTo(77, 9);
  });

  it('rejects degenerate input', () => {
    const line = [0, 1, 2, 3].map((i) => ({ x: i, y: i }));
    expect(computeHomography(line, line)).toBeNull();
    expect(computeHomography(line.slice(0, 3), line.slice(0, 3))).toBeNull();
  });
});
