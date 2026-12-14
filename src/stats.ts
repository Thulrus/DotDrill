import type { Pt } from './targets';

export interface GroupStats {
  n: number;
  /** Mean point of impact, page mm. */
  mpi: Pt | null;
  /** MPI offset from the aim point in mm: +x right, +y up. */
  offset: Pt | null;
  offsetDist: number | null;
  /** Largest centre-to-centre distance between any two hits, mm. */
  extremeSpread: number | null;
  /** Mean distance of the hits from the MPI, mm. */
  meanRadius: number | null;
}

export function groupStats(points: Pt[], aim: Pt): GroupStats {
  const n = points.length;
  if (n === 0) return { n, mpi: null, offset: null, offsetDist: null, extremeSpread: null, meanRadius: null };
  const mpi = { x: points.reduce((s, p) => s + p.x, 0) / n, y: points.reduce((s, p) => s + p.y, 0) / n };
  const offset = { x: mpi.x - aim.x, y: aim.y - mpi.y };
  let es = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) es = Math.max(es, Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y));
  const meanRadius = points.reduce((s, p) => s + Math.hypot(p.x - mpi.x, p.y - mpi.y), 0) / n;
  return { n, mpi, offset, offsetDist: Math.hypot(offset.x, offset.y), extremeSpread: n > 1 ? es : null, meanRadius };
}

/** "3.2 mm high, 1.0 mm left" style description of an offset (+x right, +y up). */
export function describeOffset(o: Pt | null, digits = 1): string {
  if (!o) return '–';
  const parts: string[] = [];
  if (Math.abs(o.y) >= 0.05) parts.push(`${Math.abs(o.y).toFixed(digits)} mm ${o.y > 0 ? 'high' : 'low'}`);
  if (Math.abs(o.x) >= 0.05) parts.push(`${Math.abs(o.x).toFixed(digits)} mm ${o.x > 0 ? 'right' : 'left'}`);
  return parts.length ? parts.join(', ') : 'centred';
}
