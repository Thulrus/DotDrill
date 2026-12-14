import { describe, expect, it } from 'vitest';
import { Pipeline } from '../src/vision/pipeline';
import { syntheticSession } from './helpers/session';

describe('replay harness: synthetic session through the full pipeline', () => {
  it('counts every shot once, ignores hand, held light and lighting change, and maps hits within 3 mm', () => {
    const { frames, truth, fps } = syntheticSession({ shots: 20, seed: 11 });
    const dt = 1000 / fps;
    const p = new Pipeline({ useMarkers: true, targetId: 'auto' });
    const shots = [];
    let paused = 0;
    for (const f of frames) {
      const r = p.process(f);
      shots.push(...r.shots);
      if (r.tracking.state === 'paused') paused++;
    }
    shots.push(...p.flush());
    expect(paused).toBe(0);
    expect(p.merger.rejectedLong).toBe(1);
    // Every real shot found once, at the right time and within 3 mm on the page; nothing else counted.
    for (const s of truth) {
      const d = shots.find((x) => Math.abs(x.t - s.t) < dt / 2);
      expect(d, `shot at ${s.t.toFixed(0)} ms`).toBeDefined();
      expect(Math.hypot(d!.page!.x - s.page.x, d!.page!.y - s.page.y)).toBeLessThan(3);
    }
    expect(shots.length).toBe(truth.length);
  });
});
