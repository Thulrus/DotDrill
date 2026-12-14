import { describe, expect, it } from 'vitest';
import { groupStats, describeOffset } from '../src/stats';

describe('group statistics', () => {
  const aim = { x: 100, y: 100 };
  it('handles an empty group', () => {
    expect(groupStats([], aim)).toMatchObject({ n: 0, mpi: null, extremeSpread: null });
  });
  it('handles a single shot', () => {
    const s = groupStats([{ x: 103, y: 96 }], aim);
    expect(s.mpi).toEqual({ x: 103, y: 96 });
    expect(s.offset).toEqual({ x: 3, y: 4 });
    expect(s.offsetDist).toBe(5);
    expect(s.extremeSpread).toBeNull();
    expect(s.meanRadius).toBe(0);
  });
  it('computes MPI, offset, extreme spread and mean radius', () => {
    // Square of side 10 centred at (110, 90): 10 mm right and 10 mm high of the aim point.
    const pts = [{ x: 105, y: 85 }, { x: 115, y: 85 }, { x: 115, y: 95 }, { x: 105, y: 95 }];
    const s = groupStats(pts, aim);
    expect(s.mpi).toEqual({ x: 110, y: 90 });
    expect(s.offset).toEqual({ x: 10, y: 10 });
    expect(s.extremeSpread).toBeCloseTo(Math.hypot(10, 10), 9);
    expect(s.meanRadius).toBeCloseTo(Math.hypot(5, 5), 9);
    expect(describeOffset(s.offset)).toBe('10.0 mm high, 10.0 mm right');
  });
});
