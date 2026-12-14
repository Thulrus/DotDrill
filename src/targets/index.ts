import data from './targets.json';

export interface Pt { x: number; y: number }
export interface MarkerDef { id: number; x: number; y: number; size: number }
export interface RingDef { r: number; score: number }
export interface TargetDef {
  id: string;
  name: string;
  description: string;
  paper: { name: string; width: number; height: number };
  markers: MarkerDef[];
  aim: Pt;
  rings: RingDef[];
  checkBar: { x: number; y: number; length: number };
}

export const MARKER_DICTIONARY: string = data.dictionary;
export const TARGETS: TargetDef[] = data.targets.map((t) => ({
  ...t,
  rings: [...t.rings].sort((a, b) => a.r - b.r),
}));

export function getTarget(id: string): TargetDef {
  return TARGETS.find((t) => t.id === id) ?? TARGETS[0];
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
