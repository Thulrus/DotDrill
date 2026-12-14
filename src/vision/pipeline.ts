/**
 * The full per-frame pipeline: marker tracking (about twice a second), detection-area mask, flash detection
 * and shot merging. Deterministic for a given sequence of frames and config, so the live app, the replay
 * page and the Node replay harness all run the same code.
 */
import { getTarget, detectionArea, markerCorners, targetForMarkerIds, type Pt, type TargetDef } from '../targets';
import { applyH, invert, type Mat3 } from './homography';
import { createDetectorState, detectFrame, resetBackground, setRoi, DEFAULT_DETECTOR, type Blob, type DetectResult, type DetectorSettings, type DetectorState, type Frame } from './detector';
import { ShotMerger, DEFAULT_MERGER, type MergerSettings, type Shot } from './shots';
import { findMarkers, fitTarget, type SeenMarker } from './markers';

export interface PipelineConfig {
  detector: DetectorSettings;
  merger: MergerSettings;
  /** Track the printed target. Off = detect anywhere in the frame (the detection test page). */
  useMarkers: boolean;
  /** Target to track, or 'auto' to pick it from the marker IDs seen. */
  targetId: string;
  markerIntervalMs: number;
  /** Detection pauses when any of the target's markers has been hidden this long. */
  markerLostMs: number;
  /** Re-run marker detection on processed frames by itself (replay). Off when the caller passes marker frames. */
  autoMarkers: boolean;
}

export const DEFAULT_PIPELINE: PipelineConfig = {
  detector: DEFAULT_DETECTOR,
  merger: DEFAULT_MERGER,
  useMarkers: true,
  targetId: 'auto',
  markerIntervalMs: 500,
  markerLostMs: 2000,
  autoMarkers: true,
};

export type TrackingState = 'off' | 'searching' | 'tracking' | 'paused';

export interface TrackingInfo {
  state: TrackingState;
  targetId: string | null;
  /** Target marker IDs seen in the last marker pass. */
  visible: number[];
  /** Target marker IDs hidden longer than markerLostMs. */
  missing: number[];
  /** Page mm to processed-frame px. */
  H: Mat3 | null;
  errorPx: number | null;
}

export interface PipelineShot extends Shot {
  /** Page position in mm, or null when not tracking a target. */
  page: Pt | null;
}

export interface PipelineResult {
  t: number;
  width: number;
  height: number;
  blobs: Blob[];
  shots: PipelineShot[];
  tracking: TrackingInfo;
  lightingChange: boolean;
  /** Mean laser-channel level in the detection area (0-255), or null when not detecting. */
  level: number | null;
  /** Candidate dots rejected on this frame, with the reason (diagnostics). */
  rejects: DetectResult['rejects'];
  /** Markers found on this frame, in processed-frame px, when a marker pass ran. */
  markers: SeenMarker[] | null;
  moved: boolean;
  procMs: number;
}

/** Marker drift (px) that moves the detection area to follow the target. A hand-held phone drifts this much all the time. */
const MOVE_PX = 2;
/** Marker jump, as a fraction of the frame width, that also relearns the background and drops a flash in progress. */
const JUMP_FRAC = 0.04;

export class Pipeline {
  cfg: PipelineConfig;
  private det: DetectorState | null = null;
  readonly merger: ShotMerger;
  private target: TargetDef | null = null;
  private H: Mat3 | null = null;
  private Hinv: Mat3 | null = null;
  private errorPx: number | null = null;
  private fitIds = 0;
  private lastSeen = new Map<number, number>();
  private lastMarkerT = -Infinity;
  private visible: number[] = [];

  constructor(cfg: Partial<PipelineConfig> = {}) {
    this.cfg = { ...DEFAULT_PIPELINE, ...cfg };
    this.merger = new ShotMerger(this.cfg.merger);
  }

  configure(cfg: Partial<PipelineConfig>): void {
    const markersChanged = (cfg.useMarkers !== undefined && cfg.useMarkers !== this.cfg.useMarkers) ||
      (cfg.targetId !== undefined && cfg.targetId !== this.cfg.targetId);
    const laserChanged = cfg.detector && cfg.detector.laser !== this.cfg.detector.laser;
    this.cfg = { ...this.cfg, ...cfg };
    this.merger.settings = this.cfg.merger;
    if (markersChanged) this.resetTracking();
    if (laserChanged && this.det) resetBackground(this.det);
  }

  /** Clears the shot history, the background model and the tracking. */
  reset(): void {
    this.merger.reset();
    if (this.det) resetBackground(this.det);
    this.resetTracking();
  }

  private resetTracking(): void {
    this.target = null; this.H = null; this.Hinv = null; this.errorPx = null;
    this.lastSeen.clear(); this.lastMarkerT = -Infinity; this.visible = [];
    if (this.det) setRoi(this.det, null);
  }

  get homography(): Mat3 | null { return this.H; }
  get currentTarget(): TargetDef | null { return this.target; }

  process(frame: Frame, markerFrame?: Frame | null): PipelineResult {
    const t0 = performance.now();
    if (!this.det || this.det.width !== frame.width || this.det.height !== frame.height) {
      this.det = createDetectorState(frame.width, frame.height);
      this.H = null; this.Hinv = null;
    }
    const cfg = this.cfg;
    let markers: SeenMarker[] | null = null;
    let moved = false;

    if (cfg.useMarkers) {
      const due = frame.t - this.lastMarkerT >= cfg.markerIntervalMs;
      const mf = markerFrame ?? (cfg.autoMarkers && due ? frame : null);
      if (mf) {
        this.lastMarkerT = frame.t;
        const sx = frame.width / mf.width, sy = frame.height / mf.height;
        const seen = findMarkers(mf).map((m) => ({ id: m.id, corners: m.corners.map((c) => ({ x: c.x * sx, y: c.y * sy })) }));
        markers = seen;
        moved = this.updateTracking(seen, frame.t);
      }
    }

    const tracking = this.trackingInfo(frame.t);
    let blobs: Blob[] = [];
    let lightingChange = false;
    let level: number | null = null;
    let rejects: DetectResult['rejects'] = [];
    const shots: PipelineShot[] = [];
    if (!cfg.useMarkers || tracking.state === 'tracking') {
      const r = detectFrame(this.det, frame, cfg.detector);
      blobs = r.blobs;
      lightingChange = r.lightingChange;
      level = r.meanLevel || null;
      rejects = r.rejects;
      for (const s of this.merger.push(frame.t, blobs)) shots.push({ ...s, page: this.Hinv ? applyH(this.Hinv, s) : null });
    } else {
      // Not looking for shots: drop any flash in progress so it is not stitched to a later one.
      this.merger.abort();
    }
    return { t: frame.t, width: frame.width, height: frame.height, blobs, shots, tracking, lightingChange, level, rejects, markers, moved, procMs: performance.now() - t0 };
  }

  /** Ends a flash in progress, e.g. at the end of a clip. */
  flush(): PipelineShot[] {
    return this.merger.flush().map((s) => ({ ...s, page: this.Hinv ? applyH(this.Hinv, s) : null }));
  }

  private updateTracking(seen: SeenMarker[], t: number): boolean {
    let target = this.target;
    if (this.cfg.targetId !== 'auto') target = getTarget(this.cfg.targetId);
    else {
      const guess = targetForMarkerIds(seen.map((s) => s.id));
      const nGuess = guess ? guess.markers.filter((m) => seen.some((s) => s.id === m.id)).length : 0;
      if (guess && (!target || (guess.id !== target.id && nGuess >= 3))) {
        if (target && guess.id !== target.id) { this.lastSeen.clear(); this.H = null; }
        target = guess;
      }
    }
    if (!target) { this.visible = []; return false; }
    this.target = target;
    this.visible = target.markers.filter((m) => seen.some((s) => s.id === m.id)).map((m) => m.id);
    for (const id of this.visible) this.lastSeen.set(id, t);

    const fit = fitTarget(seen, target);
    const det = this.det!;
    const area = detectionArea(target);
    // Movement is judged from where the visible markers are versus where the current homography puts them,
    // so a marker hidden by a hand (a 3-marker fit) is not mistaken for the camera moving.
    let deviation = Infinity;
    if (this.H) {
      deviation = 0;
      for (const m of target.markers) {
        const sm = seen.find((x) => x.id === m.id);
        if (!sm) continue;
        markerCorners(m).forEach((c, k) => {
          const q = applyH(this.H!, c);
          deviation = Math.max(deviation, Math.hypot(q.x - sm.corners[k].x, q.y - sm.corners[k].y));
        });
      }
    }
    if (!fit || fit.errorPx > 6) return false;
    const drifted = this.H !== null && deviation > MOVE_PX;
    // Small drift only moves the detection area: the detector works on laser colour, which drift barely changes
    // on a black-and-white target. Relearning the background on every drift left it blind most of the time.
    const moved = this.H !== null && deviation > Math.max(8, JUMP_FRAC * det.width);
    const refine = fit.ids.length === 4 && (this.errorPx === null || this.fitIds < 4 || fit.errorPx < this.errorPx * 0.8);
    if (!this.H || drifted || refine) {
      this.H = fit.H;
      this.Hinv = invert(fit.H);
      this.errorPx = fit.errorPx;
      this.fitIds = fit.ids.length;
      // Markers (with a 3 mm margin) are not part of the target face: a hand over one is not a shot.
      const holes = target.markers.map((m) => markerCorners({ ...m, x: m.x - 3, y: m.y - 3, size: m.size + 6 }).map((c) => applyH(fit.H, c)));
      setRoi(det, area.map((p) => applyH(fit.H, p)), holes);
    }
    if (moved) { resetBackground(det); this.merger.abort(); }
    return moved;
  }

  private trackingInfo(t: number): TrackingInfo {
    if (!this.cfg.useMarkers) return { state: 'off', targetId: null, visible: [], missing: [], H: null, errorPx: null };
    const target = this.target;
    if (!target || !this.H) return { state: 'searching', targetId: target?.id ?? null, visible: this.visible, missing: [], H: null, errorPx: null };
    const missing = target.markers.filter((m) => t - (this.lastSeen.get(m.id) ?? -Infinity) > this.cfg.markerLostMs).map((m) => m.id);
    return { state: missing.length ? 'paused' : 'tracking', targetId: target.id, visible: this.visible, missing, H: this.H, errorPx: this.errorPx };
  }
}

