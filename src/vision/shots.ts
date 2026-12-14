/**
 * Merges per-frame detections into shots. A laser cartridge pulse lights up one to a few consecutive
 * frames; those become one shot, timed at the first frame. A light that stays on longer than
 * maxDurationMs is not a shot, and an event that starts within lockoutMs of the previous shot is merged
 * into it.
 */
import type { Blob } from './detector';

export interface MergerSettings {
  lockoutMs: number;
  maxDurationMs: number;
  /** A detection-free gap longer than this ends the current flash. */
  gapMs: number;
}

// maxDurationMs: a pointer pressed briefly by hand stays on 150-550 ms in a real clip; a laser cartridge pulse is shorter.
export const DEFAULT_MERGER: MergerSettings = { lockoutMs: 150, maxDurationMs: 1000, gapMs: 90 };

export interface Shot {
  /** Time of the first frame of the flash, ms. */
  t: number;
  /** Position in frame pixels: the strongest detection among the flash's first three frames. */
  x: number;
  y: number;
  durationMs: number;
  frames: number;
  energy: number;
}

interface Event { start: number; last: number; frames: number; best: Blob }

export class ShotMerger {
  private ev: Event | null = null;
  private lastShotT = -Infinity;
  rejectedLong = 0;
  rejectedLockout = 0;

  constructor(public settings: MergerSettings = DEFAULT_MERGER) {}

  /** Feed every processed frame, with or without detections, in time order. Returns shots that just completed. */
  push(t: number, blobs: Blob[]): Shot[] {
    const out: Shot[] = [];
    if (this.ev && t - this.ev.last > this.settings.gapMs) {
      const s = this.close();
      if (s) out.push(s);
    }
    if (blobs.length) {
      const b = blobs.reduce((a, c) => (c.energy > a.energy ? c : a));
      if (!this.ev) this.ev = { start: t, last: t, frames: 1, best: b };
      else {
        this.ev.last = t;
        this.ev.frames++;
        if (this.ev.frames <= 3 && b.energy > this.ev.best.energy) this.ev.best = b;
      }
    }
    return out;
  }

  /** Ends any flash in progress (end of a clip). */
  flush(): Shot[] {
    const s = this.ev ? this.close() : null;
    return s ? [s] : [];
  }

  /** True while a flash is being tracked. */
  get active(): boolean { return this.ev !== null; }

  reset(): void {
    this.ev = null;
    this.lastShotT = -Infinity;
    this.rejectedLong = 0;
    this.rejectedLockout = 0;
  }

  /** Drops a flash in progress without emitting it (the camera or target moved). */
  abort(): void { this.ev = null; }

  private close(): Shot | null {
    const ev = this.ev!;
    this.ev = null;
    const durationMs = ev.last - ev.start;
    if (durationMs > this.settings.maxDurationMs) { this.rejectedLong++; return null; }
    if (ev.start - this.lastShotT < this.settings.lockoutMs) { this.rejectedLockout++; return null; }
    this.lastShotT = ev.start;
    return { t: ev.start, x: ev.best.x, y: ev.best.y, durationMs, frames: ev.frames, energy: ev.best.energy };
  }
}
