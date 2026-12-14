import { describe, expect, it } from 'vitest';
import { ShotMerger } from '../src/vision/shots';
import type { Blob } from '../src/vision/detector';

const blob = (x: number, energy = 100): Blob => ({ x, y: 10, area: 9, energy, peak: 50, w: 3, h: 3, colorPx: 3 });
const FRAME = 1000 / 60;

/** Feeds frames 0..n-1 at 60 fps, with a detection on the frames listed. */
function run(m: ShotMerger, n: number, on: (i: number) => Blob[] | null) {
  const shots = [];
  for (let i = 0; i < n; i++) shots.push(...m.push(i * FRAME, on(i) ?? []));
  shots.push(...m.flush());
  return shots;
}

describe('shot merging', () => {
  it('merges a flash spanning consecutive frames into one shot timed at its first frame', () => {
    const m = new ShotMerger();
    const shots = run(m, 30, (i) => (i >= 10 && i <= 12 ? [blob(i === 11 ? 50 : 40, i === 11 ? 300 : 100)] : null));
    expect(shots).toHaveLength(1);
    expect(shots[0].t).toBeCloseTo(10 * FRAME);
    expect(shots[0].frames).toBe(3);
    expect(shots[0].x).toBe(50); // strongest of the first three frames
  });

  it('bridges a single dropped frame inside one flash', () => {
    const m = new ShotMerger();
    expect(run(m, 30, (i) => (i === 10 || i === 12 ? [blob(1)] : null))).toHaveLength(1);
  });

  it('counts flashes further apart than the lockout separately', () => {
    const m = new ShotMerger();
    // 15 frames apart = 250 ms.
    expect(run(m, 100, (i) => (i % 15 === 5 ? [blob(1)] : null))).toHaveLength(7);
  });

  it('merges a second flash inside the lockout into the first shot', () => {
    const m = new ShotMerger({ lockoutMs: 150, maxDurationMs: 500, gapMs: 40 });
    // Flashes at frames 10 and 16 (100 ms apart, gap > 40 ms): two events, the second inside the lockout.
    const shots = run(m, 40, (i) => (i === 10 || i === 16 ? [blob(1)] : null));
    expect(shots).toHaveLength(1);
    expect(m.rejectedLockout).toBe(1);
  });

  it('honours an adjusted lockout', () => {
    const m = new ShotMerger({ lockoutMs: 50, maxDurationMs: 500, gapMs: 40 });
    expect(run(m, 40, (i) => (i === 10 || i === 16 ? [blob(1)] : null))).toHaveLength(2);
  });

  it('ignores a light that stays on longer than 1 s', () => {
    const m = new ShotMerger();
    const shots = run(m, 120, (i) => (i >= 10 && i < 80 ? [blob(1)] : null)); // ~1150 ms
    expect(shots).toHaveLength(0);
    expect(m.rejectedLong).toBe(1);
  });

  it('accepts a flash just under 1 s (a laser pointer pressed by hand)', () => {
    const m = new ShotMerger();
    expect(run(m, 120, (i) => (i >= 10 && i < 69 ? [blob(1)] : null))).toHaveLength(1);
  });
});
