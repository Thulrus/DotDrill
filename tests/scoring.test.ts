import { describe, expect, it } from 'vitest';
import { scoreHit, onPage, maxScore } from '../src/scoring';
import { detectionArea, getTarget, nearestAim, TARGETS, zoneBounds, type Pt, type TargetDef } from '../src/targets';
import { bounds, contains } from '../src/targets/shapes';
import { groupStats } from '../src/stats';

/** Every aim point lands on a positive scoring zone. */
const maxScoreAt = (t: TargetDef, a: Pt) => { const s = scoreHit(t, a); return s > 0 ? s : NaN; };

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
      // Scoring zones sit inside the detection area and clear of every marker and its white border.
      const b = zoneBounds(tt), area = detectionArea(tt);
      expect(b.x0).toBeGreaterThan(area[0].x);
      expect(b.y0).toBeGreaterThan(area[0].y);
      expect(b.x1).toBeLessThan(area[2].x);
      expect(b.y1).toBeLessThan(area[2].y);
      for (const z of tt.zones) {
        const zb = bounds(z.shape);
        for (const m of tt.markers) {
          const q = m.size / 8;
          const clear = zb.x1 < m.x - q || zb.x0 > m.x + m.size + q || zb.y1 < m.y - q || zb.y0 > m.y + m.size + q;
          expect(clear, `${tt.id} zone overlaps marker ${m.id}`).toBe(true);
        }
      }
      expect(tt.aims.length).toBeGreaterThan(0);
      for (const a of tt.aims) expect(scoreHit(tt, a)).toBe(maxScoreAt(tt, a));
    }
    // Marker IDs are unique across targets so the app can tell which one is printed.
    const all = TARGETS.flatMap((x) => x.markers.map((m) => m.id));
    expect(new Set(all).size).toBe(all.length);
    // Letter target: IDs 0-3 clockwise from top-left, 30 mm, 10 mm in from the edges.
    expect(t.markers.map((m) => [m.id, m.x, m.y, m.size])).toEqual([[0, 10, 10, 30], [1, 175.9, 10, 30], [2, 175.9, 239.4, 30], [3, 10, 239.4, 30]]);
  });
});

describe('shapes', () => {
  it('hit-tests every shape kind, edges included', () => {
    expect(contains({ kind: 'circle', cx: 0, cy: 0, r: 5 }, { x: 3, y: 4 })).toBe(true);
    expect(contains({ kind: 'circle', cx: 0, cy: 0, r: 5 }, { x: 3.1, y: 4 })).toBe(false);
    expect(contains({ kind: 'rect', x: 0, y: 0, w: 10, h: 5 }, { x: 10, y: 5 })).toBe(true);
    expect(contains({ kind: 'rect', x: 0, y: 0, w: 10, h: 5 }, { x: 10.1, y: 5 })).toBe(false);
    const e = { kind: 'ellipse' as const, cx: 0, cy: 0, rx: 10, ry: 2 };
    expect(contains(e, { x: 9, y: 0 })).toBe(true);
    expect(contains(e, { x: 0, y: 3 })).toBe(false);
    expect(contains({ ...e, rot: 90 }, { x: 0, y: 9 })).toBe(true);
    expect(contains({ ...e, rot: 90 }, { x: 9, y: 0 })).toBe(false);
    const tri = { kind: 'poly' as const, pts: [[0, 0], [10, 0], [0, 10]] as [number, number][] };
    expect(contains(tri, { x: 2, y: 2 })).toBe(true);
    expect(contains(tri, { x: 6, y: 6 })).toBe(false);
    // Sector straddling "up" (angles wrap through 0).
    const sec = { kind: 'sector' as const, cx: 0, cy: 0, r0: 5, r1: 10, a0: -9, a1: 9 };
    expect(contains(sec, { x: 0, y: -7 })).toBe(true);
    expect(contains(sec, { x: 1, y: -7 })).toBe(true);
    expect(contains(sec, { x: -1, y: -7 })).toBe(true);
    expect(contains(sec, { x: 3, y: -7 })).toBe(false); // ~23 degrees right
    expect(contains(sec, { x: 0, y: -4 })).toBe(false); // inside r0
    expect(contains(sec, { x: 0, y: 7 })).toBe(false); // straight down
  });
});

describe('fun targets', () => {
  const at = (t: TargetDef, x: number, y: number) => scoreHit(t, { x: t.paper.width / 2 + x, y: t.paper.height / 2 + y });

  it('come in Letter and A4 with matching zones', () => {
    for (const t of TARGETS.filter((x) => x.group === 'fun' && x.paper.name === 'A4')) {
      const l = getTarget(t.id.replace(/-a4$/, '-letter'));
      expect(l.id).not.toBe(TARGETS[0].id);
      expect(l.zones.length).toBe(t.zones.length);
      expect(maxScore(l)).toBe(maxScore(t));
    }
    expect(TARGETS.filter((x) => x.group === 'fun').length).toBeGreaterThanOrEqual(16);
  });

  it('keeps the classic marker IDs', () => {
    expect(getTarget('letter-precision').markers.map((m) => m.id)).toEqual([4, 5, 6, 7]);
    expect(getTarget('a4-rings').markers.map((m) => m.id)).toEqual([8, 9, 10, 11]);
    expect(getTarget('a4-precision').markers.map((m) => m.id)).toEqual([12, 13, 14, 15]);
    expect(getTarget('nine-dots-letter').markers.map((m) => m.id)).toEqual([16, 17, 18, 19]);
    expect(getTarget('nine-dots-a4').markers.map((m) => m.id)).toEqual([20, 21, 22, 23]);
  });

  it('scores the dartboard', () => {
    const t = getTarget('darts-letter');
    const k = 78 / 170;
    expect(maxScore(t)).toBe(60);
    expect(at(t, 0, 0)).toBe(50);
    expect(at(t, 0, -10 * k)).toBe(25);
    expect(at(t, 0, -103 * k)).toBe(60); // triple 20, straight up
    expect(at(t, 0, -166 * k)).toBe(40); // double 20
    expect(at(t, 0, -60 * k)).toBe(20);
    expect(at(t, 0, 103 * k)).toBe(9); // triple 3 straight down
    expect(at(t, 166 * k, 0)).toBe(12); // double 6, to the right
    expect(at(t, 0, -175 * k)).toBe(0);
  });

  it('charges for hitting the hostage', () => {
    const t = getTarget('hostage-a4');
    expect(at(t, -32, 34 - 68 * 0.8)).toBe(-10); // hostage head
    expect(at(t, 22, 13.8 - 69 * 0.85)).toBe(5); // threat head box
    expect(at(t, 10, 40)).toBe(-10); // hostage in front of the threat's chest
  });

  it('scores the corner spades as a bonus', () => {
    const t = getTarget('ace-letter');
    expect(at(t, 0, 0)).toBe(10);
    expect(at(t, -50, -56)).toBe(25);
    expect(at(t, 50, 56)).toBe(25);
    expect(at(t, 40, -70)).toBe(1);
    expect(at(t, 70, 0)).toBe(0);
  });

  it('measures groups from the nearest dot', () => {
    const t = getTarget('nine-dots-letter');
    const shots = t.aims.map((a) => ({ x: a.x + 2, y: a.y - 1 }));
    const st = groupStats(shots, t.aims);
    expect(st.mpi).toBeNull();
    expect(st.offset!.x).toBeCloseTo(2);
    expect(st.offset!.y).toBeCloseTo(1);
    expect(st.extremeSpread).toBeCloseTo(0);
    expect(nearestAim(t, shots[4])).toEqual(t.aims[4]);
    for (const s of shots) expect(scoreHit(t, s)).toBe(10);
  });
});
