/**
 * Pumps video frames through the detection pipeline. Every new camera frame is scaled to the processing
 * width and handed to a Web Worker in order (none are skipped); about twice a second a larger frame goes
 * along for marker tracking. Falls back to running the pipeline on the main thread without workers.
 */
import { Pipeline, type PipelineConfig, type PipelineResult, type PipelineShot } from './vision/pipeline';
import type { Frame } from './vision/detector';
import type { WorkerIn } from './vision/worker';

export interface EngineStats {
  fps: number;
  procMs: number;
  backlog: number;
  /** Frames the browser presented that were never handed to us (main thread too busy). */
  missed: number;
  videoW: number;
  videoH: number;
  procW: number;
  procH: number;
  worker: boolean;
  rejectedLong: number;
  rejectedLockout: number;
  lightingChanges: number;
}

type VFCMeta = { mediaTime: number; presentedFrames: number; captureTime?: number; expectedDisplayTime: number };
type VideoWithVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: VFCMeta) => void) => number;
  cancelVideoFrameCallback?: (id: number) => void;
};

export class Engine {
  onResult: ((r: PipelineResult) => void) | null = null;
  onShot: ((s: PipelineShot) => void) | null = null;
  readonly stats: EngineStats = { fps: 0, procMs: 0, backlog: 0, missed: 0, videoW: 0, videoH: 0, procW: 0, procH: 0, worker: false, rejectedLong: 0, rejectedLockout: 0, lightingChanges: 0 };

  private video: VideoWithVFC;
  private worker: Worker | null = null;
  private inline: Pipeline | null = null;
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private mcanvas = document.createElement('canvas');
  private mctx: CanvasRenderingContext2D;
  private running = false;
  private handle = 0;
  private seq = 0;
  private done = 0;
  private lastMarkerT = -Infinity;
  private lastPresented = -1;
  private fpsWindow: number[] = [];
  private lastMediaTime = -1;
  private cfg: Partial<PipelineConfig>;

  /** clock 'capture' uses camera capture time (live); 'media' uses the clip's own timeline (replay). */
  constructor(video: HTMLVideoElement, cfg: Partial<PipelineConfig>, private procWidth = 640, private clock: 'capture' | 'media' = 'capture') {
    this.video = video as VideoWithVFC;
    this.cfg = { ...cfg, autoMarkers: false };
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
    this.mctx = this.mcanvas.getContext('2d', { willReadFrequently: true })!;
    try {
      this.worker = new Worker(new URL('./vision/worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => this.handleResult(e.data);
      this.worker.onerror = () => this.fallBackInline();
      this.post({ type: 'config', cfg: this.cfg });
      this.stats.worker = true;
    } catch {
      this.fallBackInline();
    }
  }

  private fallBackInline(): void {
    this.worker?.terminate();
    this.worker = null;
    this.stats.worker = false;
    this.inline = new Pipeline(this.cfg);
  }

  private post(m: WorkerIn, transfer: Transferable[] = []): void {
    if (this.worker) this.worker.postMessage(m, transfer);
    else if (this.inline) {
      if (m.type === 'config') this.inline.configure(m.cfg);
      else if (m.type === 'reset') this.inline.reset();
      else this.handleResult({ type: 'result', seq: m.seq, r: this.inline.process(m.frame, m.markerFrame), rejectedLong: this.inline.merger.rejectedLong, rejectedLockout: this.inline.merger.rejectedLockout });
    }
  }

  configure(cfg: Partial<PipelineConfig>): void {
    this.cfg = { ...this.cfg, ...cfg, autoMarkers: false };
    this.post({ type: 'config', cfg });
    if (cfg.useMarkers !== undefined || cfg.targetId !== undefined) this.lastMarkerT = -Infinity;
  }

  setProcWidth(w: number): void { this.procWidth = w; }

  reset(): void {
    this.post({ type: 'reset' });
    this.lastMarkerT = -Infinity;
    Object.assign(this.stats, { missed: 0, rejectedLong: 0, rejectedLockout: 0, lightingChanges: 0 });
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastPresented = -1;
    this.schedule();
  }

  stop(): void {
    this.running = false;
    if (this.video.cancelVideoFrameCallback) this.video.cancelVideoFrameCallback(this.handle);
    else cancelAnimationFrame(this.handle);
  }

  dispose(): void {
    this.stop();
    this.worker?.terminate();
    this.worker = null;
  }

  /** Waits until every frame handed over so far has been processed (replay). */
  async drain(): Promise<void> {
    while (this.done < this.seq) await new Promise((r) => setTimeout(r, 10));
  }

  private schedule(): void {
    if (!this.running) return;
    if (this.video.requestVideoFrameCallback) {
      this.handle = this.video.requestVideoFrameCallback((now, meta) => { this.onFrame(now, meta); this.schedule(); });
    } else {
      this.handle = requestAnimationFrame((now) => {
        const mt = this.video.currentTime;
        if (mt !== this.lastMediaTime) { this.lastMediaTime = mt; this.onFrame(now, null); }
        this.schedule();
      });
    }
  }

  private onFrame(now: number, meta: VFCMeta | null): void {
    const v = this.video;
    const vw = v.videoWidth, vh = v.videoHeight;
    if (!vw || !vh) return;
    if (meta) {
      if (this.lastPresented >= 0 && meta.presentedFrames > this.lastPresented + 1) this.stats.missed += meta.presentedFrames - this.lastPresented - 1;
      this.lastPresented = meta.presentedFrames;
    }
    const t = this.clock === 'media' ? (meta ? meta.mediaTime : v.currentTime) * 1000 : (meta?.captureTime ?? now);
    this.fpsWindow.push(now);
    while (this.fpsWindow.length && now - this.fpsWindow[0] > 1000) this.fpsWindow.shift();
    this.stats.fps = this.fpsWindow.length;

    const pw = Math.min(this.procWidth, vw), ph = Math.round((vh * pw) / vw);
    if (this.canvas.width !== pw || this.canvas.height !== ph) { this.canvas.width = pw; this.canvas.height = ph; }
    this.ctx.drawImage(v, 0, 0, pw, ph);
    const img = this.ctx.getImageData(0, 0, pw, ph);
    const frame: Frame = { width: pw, height: ph, data: img.data, t };
    let markerFrame: Frame | null = null;
    const transfer: Transferable[] = [img.data.buffer];
    if (this.cfg.useMarkers && t - this.lastMarkerT >= 500) {
      this.lastMarkerT = t;
      const mw = Math.min(1280, vw), mh = Math.round((vh * mw) / vw);
      if (mw === pw) markerFrame = { ...frame, data: img.data.slice() };
      else {
        if (this.mcanvas.width !== mw || this.mcanvas.height !== mh) { this.mcanvas.width = mw; this.mcanvas.height = mh; }
        this.mctx.drawImage(v, 0, 0, mw, mh);
        markerFrame = { width: mw, height: mh, data: this.mctx.getImageData(0, 0, mw, mh).data, t };
      }
      transfer.push(markerFrame.data.buffer as ArrayBuffer);
    }
    Object.assign(this.stats, { videoW: vw, videoH: vh, procW: pw, procH: ph });
    this.post({ type: 'frame', seq: ++this.seq, frame, markerFrame }, transfer);
    this.stats.backlog = this.seq - this.done;
  }

  private handleResult(m: { type: 'result'; seq: number; r: PipelineResult; rejectedLong: number; rejectedLockout: number }): void {
    this.done = Math.max(this.done, m.seq);
    this.stats.backlog = this.seq - this.done;
    this.stats.procMs = this.stats.procMs * 0.9 + m.r.procMs * 0.1;
    this.stats.rejectedLong = m.rejectedLong;
    this.stats.rejectedLockout = m.rejectedLockout;
    if (m.r.lightingChange) this.stats.lightingChanges++;
    this.onResult?.(m.r);
    for (const s of m.r.shots) this.onShot?.(s);
  }
}
