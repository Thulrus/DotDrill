import type { LaserColor } from './vision/detector';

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
}

export const DEFAULT_SETTINGS: Settings = {
  laser: 'red', sensitivity: 50, lockoutMs: 150, minArea: 2, maxAreaFrac: 0.002, requireColor: true,
  procWidth: 640, targetId: 'auto', muted: false, timingOffsetMs: 0, poiX: 0, poiY: 0,
  parS: 5, drawMinS: 2, drawMaxS: 5, cameraId: '', zoom: null,
};

const KEY = 'dotdrill.settings.v1';
let cache: Settings | null = null;
const listeners = new Set<(s: Settings) => void>();

export function getSettings(): Settings {
  if (cache) return cache;
  try {
    cache = { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    cache = { ...DEFAULT_SETTINGS };
  }
  return cache;
}

export function updateSettings(patch: Partial<Settings>): Settings {
  cache = { ...getSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(cache));
  for (const l of listeners) l(cache);
  return cache;
}

export function onSettings(fn: (s: Settings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
