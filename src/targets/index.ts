import data from './targets.json';
import { bounds, type Pt, type Shape } from './shapes';
import { FUN_DESIGNS } from './fun';

export type { Pt, Shape } from './shapes';
export interface MarkerDef { id: number; x: number; y: number; size: number }
export interface RingDef { r: number; score: number }
/** A scoring area. A hit scores the first zone in the target's list that contains it. */
export interface Zone { shape: Shape; score: number }
export interface Paper { name: string; width: number; height: number }
export interface TargetDef {
  id: string;
  name: string;
  description: string;
  group: 'classic' | 'fun';
  paper: Paper;
  markers: MarkerDef[];
  /** The main aim point. */
  aim: Pt;
  /** Every aim point (several on multi-target pages). Group offsets are measured from the nearest one. */
  aims: Pt[];
  zones: Zone[];
  /** Ring targets only. */
  rings?: RingDef[];
  /** Face artwork in page mm, for targets that are not plain rings. */
  art?: string;
  checkBar: { x: number; y: number; length: number };
}

export const MARKER_DICTIONARY: string = data.dictionary;

const classic: TargetDef[] = data.targets.map((t) => {
  const rings = [...t.rings].sort((a, b) => a.r - b.r);
  return {
    ...t, group: 'classic' as const, rings, aims: [t.aim],
    zones: rings.map((r) => ({ score: r.score, shape: { kind: 'circle' as const, cx: t.aim.x, cy: t.aim.y, r: r.r } })),
  };
});

const LETTER = classic.find((t) => t.id === 'letter-rings')!;
const A4 = classic.find((t) => t.id === 'a4-rings')!;

/**
 * Fun targets come in Letter and A4. Marker IDs: design i uses 16 + 8i .. 19 + 8i on Letter and the next
 * four on A4. Designs are only ever appended to FUN_DESIGNS, so printed pages keep working.
 */
const fun: TargetDef[] = FUN_DESIGNS.flatMap((d, i) => [LETTER, A4].map((base, k) => {
  const cx = base.paper.width / 2, cy = base.paper.height / 2;
  const built = d.build(cx, cy);
  return {
    id: `${d.key}-${k ? 'a4' : 'letter'}`, name: d.name, description: d.description, group: 'fun' as const,
    paper: base.paper, checkBar: base.checkBar,
    markers: base.markers.map((m, j) => ({ ...m, id: 16 + 8 * i + 4 * k + j })),
    aim: built.aims[0], aims: built.aims, zones: built.zones, art: built.art,
  };
}));

export const TARGETS: TargetDef[] = [...classic, ...fun];

export function getTarget(id: string): TargetDef {
  return TARGETS.find((t) => t.id === id) ?? TARGETS[0];
}

/** "Nine dots · A4"; classic names already say the paper. */
export function targetLabel(t: TargetDef): string {
  return t.name.includes(t.paper.name) ? t.name : `${t.name} · ${t.paper.name}`;
}

/** The aim point closest to p. */
export function nearestAim(t: TargetDef, p: Pt): Pt {
  let best = t.aims[0], bd = Infinity;
  for (const a of t.aims) { const d = Math.hypot(p.x - a.x, p.y - a.y); if (d < bd) { bd = d; best = a; } }
  return best;
}

/** Bounding box of all scoring zones, page mm. */
export function zoneBounds(t: TargetDef): { x0: number; y0: number; x1: number; y1: number } {
  const b = t.zones.map((z) => bounds(z.shape));
  return { x0: Math.min(...b.map((q) => q.x0)), y0: Math.min(...b.map((q) => q.y0)), x1: Math.max(...b.map((q) => q.x1)), y1: Math.max(...b.map((q) => q.y1)) };
}

/** The four page-space corners of a marker, clockwise from its top-left: the order js-aruco2 reports them in. */
export function markerCorners(m: MarkerDef): Pt[] {
  return [
    { x: m.x, y: m.y },
    { x: m.x + m.size, y: m.y },
    { x: m.x + m.size, y: m.y + m.size },
    { x: m.x, y: m.y + m.size },
  ];
}

/** The page area between the markers' outer corners, clockwise from top-left. Detection is limited to it. */
export function detectionArea(t: TargetDef): Pt[] {
  const xs = t.markers.map((m) => [m.x, m.x + m.size]).flat();
  const ys = t.markers.map((m) => [m.y, m.y + m.size]).flat();
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
}

/** Picks the target whose marker IDs best match the IDs seen, or null when none match. */
export function targetForMarkerIds(ids: number[]): TargetDef | null {
  let best: TargetDef | null = null;
  let bestCount = 0;
  for (const t of TARGETS) {
    const n = t.markers.filter((m) => ids.includes(m.id)).length;
    if (n > bestCount) { best = t; bestCount = n; }
  }
  return best;
}
