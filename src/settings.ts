import { DEFAULT_DETECTOR, type LaserColor } from './vision/detector';

export interface Settings {
  laser: LaserColor;
  sensitivity: number;
  lockoutMs: number;
  minArea: number;
  maxAreaFrac: number;
  requireColor: boolean;
  /** Width frames are scaled to for detection. Marker tracking uses up to 1280. */
  procWidth: number;
  /** 'auto' or a target id. */
  targetId: string;
  /** Mutes the per-hit sound. Drill beeps always play. */
  muted: boolean;
  /** Beep-to-camera delay, ms, subtracted from times measured from a beep. */
  timingOffsetMs: number;
  /** Point-of-impact correction in page mm (+x right, +y down), added to every hit. */
  poiX: number;
  poiY: number;
  parS: number;
  drawMinS: number;
  drawMaxS: number;
  cameraId: string;
  zoom: number | null;
  /**
   * Exposure compensation (EV) applied when the camera starts, where the browser allows it. Auto exposure stays
   * on, so it still adapts to the room, but a darker picture leaves the laser dot headroom above the paper.
   */
  exposureEv: number;
}

export const DEFAULT_SETTINGS: Settings = {
  laser: 'red', sensitivity: 50, lockoutMs: 150, minArea: 2, maxAreaFrac: DEFAULT_DETECTOR.maxAreaFrac, requireColor: true,
  procWidth: 640, targetId: 'auto', muted: false, timingOffsetMs: 0, poiX: 0, poiY: 0,
  parS: 5, drawMinS: 2, drawMaxS: 5, cameraId: '', zoom: null, exposureEv: -1,
};

/** Bumped when a default changes in a way saved settings must not keep. */
const VERSION = 2;

/** Drops saved values that were only ever the old defaults and no longer work. */
function migrate(saved: Partial<Settings> & { v?: number }): Partial<Settings> {
  const out = { ...saved };
  // v2: the largest dot was 0.2% of the frame, far smaller than a real phone camera's bloomed dot.
  if ((saved.v ?? 1) < 2 && saved.maxAreaFrac === 0.002) delete out.maxAreaFrac;
  delete (out as { v?: number }).v;
  return out;
}

const KEY = 'dotdrill.settings.v1';
let cache: Settings | null = null;
const listeners = new Set<(s: Settings) => void>();

export function getSettings(): Settings {
  if (cache) return cache;
  try {
    cache = { ...DEFAULT_SETTINGS, ...migrate(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    cache = { ...DEFAULT_SETTINGS };
  }
  return cache;
}

export function updateSettings(patch: Partial<Settings>): Settings {
  cache = { ...getSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify({ ...cache, v: VERSION }));
  for (const l of listeners) l(cache);
  return cache;
}

export function onSettings(fn: (s: Settings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
