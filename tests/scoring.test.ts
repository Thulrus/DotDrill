import { describe, expect, it } from 'vitest';
import { scoreHit, onPage } from '../src/scoring';
import { getTarget, TARGETS } from '../src/targets';

const t = getTarget('letter-rings');
const at = (r: number) => ({ x: t.aim.x + r, y: t.aim.y });

describe('scoring', () => {
  it('scores the letter rings per the spec', () => {
    expect(t.aim).toEqual({ x: 107.95, y: 139.7 });
    expect(scoreHit(t, t.aim)).toBe(10);
    expect(scoreHit(t, at(15))).toBe(10);
    expect(scoreHit(t, at(15.01))).toBe(9);
    expect(scoreHit(t, at(30))).toBe(9);
    expect(scoreHit(t, at(44))).toBe(8);
    expect(scoreHit(t, at(59.9))).toBe(7);
    expect(scoreHit(t, at(75))).toBe(6);
    expect(scoreHit(t, at(75.1))).toBe(0);
    expect(scoreHit(t, { x: t.aim.x - 40, y: t.aim.y - 40 })).toBe(7); // r = 56.6
  });

  it('knows the page bounds', () => {
    expect(onPage(t, { x: 1, y: 1 })).toBe(true);
    expect(onPage(t, { x: -1, y: 1 })).toBe(false);
    expect(onPage(t, { x: 215.9, y: 279.4 })).toBe(true);
  });

  it('has a valid definition for every target', () => {
    for (const tt of TARGETS) {
      expect(tt.markers).toHaveLength(4);
      const ids = tt.markers.map((m) => m.id);
      expect(new Set(ids).size).toBe(4);
      for (const m of tt.markers) {
        expect(m.x).toBeGreaterThanOrEqual(5);
        expect(m.x + m.size).toBeLessThanOrEqual(tt.paper.width - 5);
        expect(m.y + m.size).toBeLessThanOrEqual(tt.paper.height - 5);
      }
      const outer = tt.rings[tt.rings.length - 1].r;
      expect(tt.aim.x - outer).toBeGreaterThan(0);
      expect(tt.aim.x + outer).toBeLessThan(tt.paper.width);
    }
    // Marker IDs are unique across targets so the app can tell which one is printed.
    const all = TARGETS.flatMap((x) => x.markers.map((m) => m.id));
    expect(new Set(all).size).toBe(all.length);
    // Letter target: IDs 0-3 clockwise from top-left, 30 mm, 10 mm in from the edges.
    expect(t.markers.map((m) => [m.id, m.x, m.y, m.size])).toEqual([[0, 10, 10, 30], [1, 175.9, 10, 30], [2, 175.9, 239.4, 30], [3, 10, 239.4, 30]]);
  });
});
