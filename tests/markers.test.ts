import { describe, expect, it } from 'vitest';
import { findMarkers, fitTarget } from '../src/vision/markers';
import { applyH, invert } from '../src/vision/homography';
import { getTarget, TARGETS, zoneBounds, type TargetDef } from '../src/targets';
import { compose, defaultPose, downscale, poseFromCorners, renderBase, rng } from './helpers/synth';
import type { Mat3 } from '../src/vision/homography';

function check(t: TargetDef, H: Mat3, W: number, Hh: number, noise = 4) {
  const base = renderBase({ width: W, height: Hh, target: t, H, light: 210 });
  const f = compose(base, W, Hh, 0, { noise, rand: rng(3) });
  const seen = findMarkers(f);
  const fit = fitTarget(seen, null);
  return { seen, fit };
}

/** Known page points: aim, the corners of the scoring area, page area corners. */
function knownPoints(t: TargetDef) {
  const b = zoneBounds(t);
  return [t.aim, { x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }, { x: 45, y: 45 }, { x: t.paper.width - 45, y: t.paper.height - 45 }];
}

describe('marker tracking and coordinate mapping', () => {
  for (const t of TARGETS) {
    it(`finds all four markers of ${t.id} and maps known points within 3 mm (1280x720)`, () => {
      const H = defaultPose(t, 1280, 720);
      const { seen, fit } = check(t, H, 1280, 720);
      expect(seen.map((s) => s.id).sort((a, b) => a - b)).toEqual(t.markers.map((m) => m.id).sort((a, b) => a - b));
      expect(fit).not.toBeNull();
      expect(fit!.target.id).toBe(t.id);
      const toPage = invert(fit!.H)!;
      for (const p of knownPoints(t)) {
        const back = applyH(toPage, applyH(H, p));
        expect(Math.hypot(back.x - p.x, back.y - p.y)).toBeLessThan(3);
      }
    });
  }

  it('reports corners clockwise from each marker\'s top-left', () => {
    const t = getTarget('letter-rings');
    const H = defaultPose(t, 1280, 720);
    const { seen } = check(t, H, 1280, 720);
    const m0 = seen.find((s) => s.id === 0)!;
    const expected = applyH(H, { x: 10, y: 10 });
    expect(Math.hypot(m0.corners[0].x - expected.x, m0.corners[0].y - expected.y)).toBeLessThan(2);
    const tr = applyH(H, { x: 40, y: 10 });
    expect(Math.hypot(m0.corners[1].x - tr.x, m0.corners[1].y - tr.y)).toBeLessThan(2);
  });

  it('copes with a strong oblique view and a rotated page', () => {
    const t = getTarget('letter-rings');
    // Camera low and to the right, page turned ~8 degrees: a trapezoid.
    const H = poseFromCorners(t, [{ x: 420, y: 40 }, { x: 860, y: 90 }, { x: 830, y: 690 }, { x: 380, y: 650 }]);
    const { fit } = check(t, H, 1280, 720);
    expect(fit).not.toBeNull();
    const toPage = invert(fit!.H)!;
    for (const p of knownPoints(t)) {
      const back = applyH(toPage, applyH(H, p));
      expect(Math.hypot(back.x - p.x, back.y - p.y)).toBeLessThan(3);
    }
  });

  it('works at the 640x360 processing resolution', () => {
    const t = getTarget('letter-rings');
    const H = defaultPose(t, 1280, 720);
    const base = renderBase({ width: 1280, height: 720, target: t, H, light: 210 });
    const f = downscale(compose(base, 1280, 720, 0, { noise: 3, rand: rng(5) }), 2);
    const fit = fitTarget(findMarkers(f), null);
    expect(fit?.ids.length).toBe(4);
    const toPage = invert(fit!.H)!;
    for (const p of knownPoints(t)) {
      const img = applyH(H, p);
      const back = applyH(toPage, { x: img.x / 2, y: img.y / 2 });
      expect(Math.hypot(back.x - p.x, back.y - p.y)).toBeLessThan(3);
    }
  });

  it('fits from three markers when one is covered', () => {
    const t = getTarget('letter-rings');
    const H = defaultPose(t, 1280, 720);
    const base = renderBase({ width: 1280, height: 720, target: t, H, light: 210 });
    const c = applyH(H, { x: 190.9, y: 254.4 }); // centre of marker 2
    const f = compose(base, 1280, 720, 0, { patches: [{ x: c.x, y: c.y, rx: 60, ry: 60, rgb: [90, 70, 60] }] });
    const fit = fitTarget(findMarkers(f), null);
    expect(fit?.ids.sort()).toEqual([0, 1, 3]);
  });
});
