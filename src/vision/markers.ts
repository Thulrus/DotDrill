/**
 * Marker tracking: finds the target's ArUco markers in a frame and fits the page-to-image homography
 * from every visible marker corner. Uses js-aruco2 (MIT), vendored in src/vendor.
 */
import { AR } from '../vendor/aruco.js';
import { MARKER_DICTIONARY, TARGETS, markerCorners, targetForMarkerIds, type Pt, type TargetDef } from '../targets';
import { computeHomography, reprojectionError, type Mat3 } from './homography';
import type { Frame } from './detector';

export interface SeenMarker { id: number; corners: Pt[] }

let detector: InstanceType<typeof AR.Detector> | null = null;

/** All dictionary markers in the frame, corners clockwise from each marker's own top-left, in frame pixels. */
export function findMarkers(f: Frame): SeenMarker[] {
  detector ??= new AR.Detector({ dictionaryName: MARKER_DICTIONARY, maxHammingDistance: 3 });
  const known = new Set(TARGETS.flatMap((t) => t.markers.map((m) => m.id)));
  const out: SeenMarker[] = [];
  for (const m of detector.detect({ width: f.width, height: f.height, data: f.data })) {
    if (!known.has(m.id) || out.some((o) => o.id === m.id)) continue;
    // Contour points sit on pixel indices; shift to pixel-centre coordinates like the detector's blobs.
    out.push({ id: m.id, corners: m.corners.map((c) => ({ x: c.x + 0.5, y: c.y + 0.5 })) });
  }
  return out;
}

export interface Fit { target: TargetDef; H: Mat3; ids: number[]; errorPx: number }

/**
 * Fits the page (mm) to frame (px) homography for the target from the markers seen.
 * Needs at least three of the target's markers. Returns null otherwise.
 */
export function fitTarget(seen: SeenMarker[], target: TargetDef | null): Fit | null {
  const t = target ?? targetForMarkerIds(seen.map((s) => s.id));
  if (!t) return null;
  const src: Pt[] = [], dst: Pt[] = [], ids: number[] = [];
  for (const m of t.markers) {
    const s = seen.find((x) => x.id === m.id);
    if (!s) continue;
    ids.push(m.id);
    src.push(...markerCorners(m));
    dst.push(...s.corners);
  }
  if (ids.length < 3) return null;
  const H = computeHomography(src, dst);
  if (!H) return null;
  return { target: t, H, ids, errorPx: reprojectionError(H, src, dst) };
}
