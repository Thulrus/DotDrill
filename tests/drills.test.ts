import { describe, expect, it } from 'vitest';
import { Drill, STANDBY_PAR_MS, type DrillParams } from '../src/drills';
import { getTarget } from '../src/targets';

const t = getTarget('letter-rings');
const P: DrillParams = { parS: 5, drawMinS: 2, drawMaxS: 5, timingOffsetMs: 0, poiX: 0, poiY: 0 };
const aim = t.aim;

describe('drills', () => {
  it('free practice scores and never ends by itself', () => {
    const d = new Drill('free', t, P);
    d.start(0);
    for (let i = 0; i < 12; i++) d.addShot(1000 + i * 500, { x: aim.x + i, y: aim.y });
    d.tick(60000);
    expect(d.phase).toBe('live');
    expect(d.shots).toHaveLength(12);
    expect(d.shots[1].split).toBe(500);
    expect(d.totalScore()).toBe(120);
  });

  it('five-shot group ends after five shots', () => {
    const d = new Drill('five', t, P);
    d.start(0);
    for (let i = 0; i < 5; i++) d.addShot(1000 + i * 700, { x: aim.x + 20, y: aim.y });
    expect(d.phase).toBe('done');
    expect(d.addShot(9000, aim)).toBeNull();
    const rec = d.toRecord('x', 0, 'red');
    expect(rec.totalScore).toBe(45);
    expect(rec.maxScore).toBe(50);
    expect(rec.stats.offset!.x).toBeCloseTo(20);
  });

  it('draw beeps after a random 2-5 s delay and times the first shot', () => {
    const d = new Drill('draw', t, P, () => 0.5);
    const beeps = d.start(1000);
    expect(beeps).toEqual([{ kind: 'start', at: 1000 + 3500 }]);
    d.setBeepTime('start', 4520); // audio reports the real output time
    d.tick(4600);
    expect(d.phase).toBe('live');
    d.addShot(5870, aim);
    expect(d.phase).toBe('done');
    expect(d.toRecord('x', 0, 'red').drawTimeMs).toBe(1350);
    expect(d.result).toBe('Draw 1.35 s');
  });

  it('draw flags a shot before the beep as early', () => {
    const d = new Drill('draw', t, { ...P, drawMinS: 2, drawMaxS: 2 });
    d.start(0);
    d.addShot(1500, aim);
    expect(d.shots[0].flag).toBe('early');
    expect(d.totalScore()).toBe(0);
    expect(d.phase).toBe('done');
  });

  it('applies the timing offset and the point-of-impact correction', () => {
    const d = new Drill('draw', t, { ...P, drawMinS: 2, drawMaxS: 2, timingOffsetMs: 80, poiX: -16, poiY: 0 }, () => 0);
    d.start(0);
    d.addShot(3000, { x: aim.x + 16, y: aim.y });
    expect(d.shots[0].split).toBe(920);
    expect(d.shots[0].x).toBeCloseTo(aim.x);
    expect(d.shots[0].score).toBe(10);
  });

  it('par time counts hits between the beeps, with splits, and ignores late shots', () => {
    const d = new Drill('par', t, P);
    d.start(0);
    const go = STANDBY_PAR_MS, end = go + 5000;
    d.addShot(go - 100, aim); // early
    d.addShot(go + 1200, aim);
    d.addShot(go + 1600, { x: aim.x + 40, y: aim.y });
    d.tick(end + 100);
    expect(d.phase).toBe('live');
    d.addShot(end + 50, aim); // late, arrives within the grace period
    d.tick(end + 400);
    expect(d.phase).toBe('done');
    expect(d.shots.map((s) => s.flag)).toEqual(['early', undefined, undefined, 'late']);
    expect(d.counted().map((s) => s.split)).toEqual([1200, 400]);
    expect(d.totalScore()).toBe(18);
    expect(d.result).toBe('2 hits in 5 s');
  });

  it('zeroing computes the correction from the group centre', () => {
    const d = new Drill('zero', t, P);
    d.start(0);
    for (let i = 0; i < 5; i++) d.addShot(i * 1000, { x: aim.x + 10 + (i % 2), y: aim.y - 6 });
    const c = d.zeroCorrection()!;
    expect(c.x).toBeCloseTo(-10.4);
    expect(c.y).toBeCloseTo(6);
  });
});
