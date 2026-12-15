import type { Pt, TargetDef } from './targets';
import { contains } from './targets/shapes';

/** Score for a hit at page point p (mm): the first zone containing it (edge included); elsewhere 0. */
export function scoreHit(t: TargetDef, p: Pt): number {
  for (const z of t.zones) if (contains(z.shape, p)) return z.score;
  return 0;
}

export function onPage(t: TargetDef, p: Pt): boolean {
  return p.x >= 0 && p.y >= 0 && p.x <= t.paper.width && p.y <= t.paper.height;
}

export function maxScore(t: TargetDef): number {
  return Math.max(...t.zones.map((z) => z.score));
}
