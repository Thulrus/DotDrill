import type { Pt, TargetDef } from './targets';

/** Ring score for a hit at page point p (mm). Inside a ring's radius (edge included) scores that ring; elsewhere 0. */
export function scoreHit(t: TargetDef, p: Pt): number {
  const r = Math.hypot(p.x - t.aim.x, p.y - t.aim.y);
  for (const ring of t.rings) if (r <= ring.r) return ring.score;
  return 0;
}

export function onPage(t: TargetDef, p: Pt): boolean {
  return p.x >= 0 && p.y >= 0 && p.x <= t.paper.width && p.y <= t.paper.height;
}

export function maxScore(t: TargetDef): number {
  return Math.max(...t.rings.map((r) => r.score));
}
