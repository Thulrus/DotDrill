/** Live camera preview with an overlay of the tracked target, candidate dots and detected shots. */
import { h, segmented } from './dom';
import { openCamera, cameraControls, applyControl, applyExposureBias, lockForLaser, listCameras, describeTrack, type CameraHandle } from '../camera';
import { Engine } from '../engine';
import { getSettings, updateSettings, type Settings } from '../settings';
import { detectionArea, getTarget, markerCorners } from '../targets';
import { applyH } from '../vision/homography';
import type { PipelineConfig, PipelineResult, PipelineShot } from '../vision/pipeline';
import { DEFAULT_MERGER } from '../vision/shots';

export function pipelineConfig(s: Settings, useMarkers: boolean): Partial<PipelineConfig> {
  return {
    useMarkers,
    targetId: s.targetId,
    detector: { laser: s.laser, sensitivity: s.sensitivity, minArea: s.minArea, maxAreaFrac: s.maxAreaFrac, requireColor: s.requireColor },
    merger: { ...DEFAULT_MERGER, lockoutMs: s.lockoutMs },
  };
}

interface Mark { x: number; y: number; at: number; label: string }

export class CameraView {
  readonly el: HTMLElement;
  readonly video = h('video', { muted: true, playsinline: true, autoplay: true });
  private overlay = h('canvas', { class: 'overlay' });
  private msg = h('div', { class: 'cam-msg' });
  engine: Engine | null = null;
  cam: CameraHandle | null = null;
  last: PipelineResult | null = null;
  private marks: Mark[] = [];
  private raf = 0;
  onShot: ((s: PipelineShot) => void) | null = null;
  onResult: ((r: PipelineResult) => void) | null = null;
  readonly ready: (() => void)[] = [];

  constructor(private useMarkers: boolean, opts: { compact?: boolean } = {}) {
    this.el = h('div', { class: `cam ${opts.compact ? 'compact' : ''}` }, this.video, this.overlay, this.msg);
    this.message('Camera off');
  }

  message(text: string | null): void {
    this.msg.textContent = text ?? '';
    this.msg.hidden = !text;
  }

  async start(): Promise<boolean> {
    const s = getSettings();
    this.message('Starting camera…');
    try {
      this.cam = await openCamera(this.video, s.cameraId || undefined);
    } catch (e) {
      this.message(`Camera unavailable: ${(e as Error).message || e}. Allow camera access and use HTTPS.`);
      return false;
    }
    if (s.zoom !== null) await applyControl(this.cam.track, 'zoom', s.zoom).catch(() => undefined);
    if (s.exposureEv !== 0) await applyExposureBias(this.cam.track, s.exposureEv);
    this.message(null);
    this.el.style.aspectRatio = `${this.video.videoWidth} / ${this.video.videoHeight}`;
    this.engine = new Engine(this.video, pipelineConfig(s, this.useMarkers), s.procWidth);
    this.engine.onResult = (r) => { this.last = r; this.onResult?.(r); };
    this.engine.onShot = (shot) => this.onShot?.(shot);
    this.engine.start();
    this.draw();
    this.ready.forEach((f) => f());
    return true;
  }

  setUseMarkers(v: boolean): void {
    this.useMarkers = v;
    this.engine?.configure({ useMarkers: v });
  }

  applySettings(s: Settings = getSettings()): void {
    this.engine?.configure(pipelineConfig(s, this.useMarkers));
    this.engine?.setProcWidth(s.procWidth);
  }

  /** Shows a ring and label where a shot landed in the camera image. */
  mark(x: number, y: number, label: string): void {
    this.marks.push({ x, y, at: performance.now(), label });
    if (this.marks.length > 60) this.marks.shift();
  }

  clearMarks(): void { this.marks = []; }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.engine?.dispose();
    this.engine = null;
    this.cam?.stop();
    this.cam = null;
  }

  private draw = (): void => {
    this.raf = requestAnimationFrame(this.draw);
    const c = this.overlay, r = this.last;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(c.clientWidth * dpr), H = Math.round(c.clientHeight * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, W, H);
    if (!r) return;
    const k = W / r.width;
    const P = (p: { x: number; y: number }) => [p.x * k, p.y * k] as const;
    const tr = r.tracking;
    if (tr.H && tr.targetId) {
      const t = getTarget(tr.targetId);
      const ok = tr.state === 'tracking';
      g.lineWidth = 2 * dpr;
      g.strokeStyle = ok ? 'rgba(60,220,120,.9)' : 'rgba(255,170,0,.9)';
      g.beginPath();
      detectionArea(t).forEach((p, i) => { const [x, y] = P(applyH(tr.H!, p)); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
      g.closePath(); g.stroke();
      for (const m of t.markers) {
        const vis = tr.visible.includes(m.id);
        g.strokeStyle = vis ? 'rgba(60,220,120,.9)' : 'rgba(255,60,60,.95)';
        g.lineWidth = (vis ? 2 : 4) * dpr;
        g.beginPath();
        markerCorners(m).forEach((p, i) => { const [x, y] = P(applyH(tr.H!, p)); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
        g.closePath(); g.stroke();
      }
      g.strokeStyle = 'rgba(60,220,120,.7)'; g.lineWidth = 1.5 * dpr;
      const k = (t.aims.length > 1 ? 6 : 10) * dpr;
      g.beginPath();
      for (const a of t.aims) { const [ax, ay] = P(applyH(tr.H, a)); g.moveTo(ax - k, ay); g.lineTo(ax + k, ay); g.moveTo(ax, ay - k); g.lineTo(ax, ay + k); }
      g.stroke();
    }
    g.strokeStyle = 'rgba(255,230,0,.9)'; g.lineWidth = 1.5 * dpr;
    for (const b of r.blobs) { const [x, y] = P(b); g.beginPath(); g.arc(x, y, 8 * dpr, 0, Math.PI * 2); g.stroke(); }
    const now = performance.now();
    g.font = `${13 * dpr}px system-ui, sans-serif`;
    for (const m of this.marks) {
      const age = (now - m.at) / 1000;
      const a = age < 3 ? 1 : Math.max(0.35, 1 - (age - 3) / 10);
      const [x, y] = P(m);
      g.strokeStyle = `rgba(255,60,60,${a})`; g.fillStyle = `rgba(255,255,255,${a})`;
      g.lineWidth = 2.5 * dpr;
      g.beginPath(); g.arc(x, y, (age < 0.3 ? 16 : 10) * dpr, 0, Math.PI * 2); g.stroke();
      g.fillText(m.label, x + 12 * dpr, y - 10 * dpr);
    }
  };
}

/** Camera picker, the "lock for laser" button and every manual control the camera exposes. */
export function cameraControlsPanel(view: CameraView): HTMLElement {
  const box = h('div', { class: 'controls' });
  const notes = h('ul', { class: 'notes' });
  const render = async () => {
    box.replaceChildren();
    const track = view.cam?.track;
    if (!track) { box.append(h('p', { class: 'muted' }, 'Start the camera to see its controls.')); return; }
    const cams = await listCameras();
    if (cams.length > 1) {
      const sel = h('select', { onchange: async () => { updateSettings({ cameraId: sel.value }); view.stop(); await view.start(); void render(); } },
        ...cams.map((c, i) => h('option', { value: c.deviceId, selected: c.deviceId === track.getSettings().deviceId }, c.label || `Camera ${i + 1}`)));
      box.append(h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Camera'), sel));
    }
    box.append(h('p', { class: 'muted small' }, describeTrack(track)));
    box.append(h('button', { class: 'btn', onclick: async () => {
      notes.replaceChildren(...(await lockForLaser(track)).map((n) => h('li', null, n)));
      const ev = (track.getSettings() as { exposureCompensation?: number }).exposureCompensation;
      if (typeof ev === 'number') updateSettings({ exposureEv: ev });
      void render();
    } }, 'Lock focus, white balance and lower exposure'), notes);
    const controls = cameraControls(track);
    if (!controls.length) box.append(h('p', { class: 'muted small' }, 'This browser exposes no manual camera controls. Chrome on Android usually exposes the most.'));
    for (const c of controls) {
      if (c.kind === 'select') {
        box.append(h('label', { class: 'field' }, h('span', { class: 'field-label' }, c.label),
          segmented(c.options!.map((o) => [o, o] as [string, string]), String(c.value ?? ''), (v) => void applyControl(track, c.key, v).then(render).catch(() => undefined))));
      } else if (c.kind === 'toggle') {
        const input = h('input', { type: 'checkbox' });
        input.checked = Boolean(c.value);
        input.addEventListener('change', () => void applyControl(track, c.key, input.checked).catch(() => undefined));
        box.append(h('label', { class: 'check' }, input, h('span', null, c.label)));
      } else {
        const out = h('output', null, fmt(c.value as number, c.step!));
        const input = h('input', { type: 'range', min: c.min, max: c.max, step: c.step, value: String(c.value ?? c.min) });
        input.addEventListener('input', () => { out.textContent = fmt(Number(input.value), c.step!); });
        input.addEventListener('change', () => {
          void applyControl(track, c.key, Number(input.value)).catch(() => undefined);
          if (c.key === 'zoom') updateSettings({ zoom: Number(input.value) });
          if (c.key === 'exposureCompensation') updateSettings({ exposureEv: Number(input.value) });
        });
        box.append(h('label', { class: 'field' }, h('span', { class: 'field-label' }, `${c.label}${c.unit ? ` (${c.unit})` : ''}`, out), input));
      }
    }
  };
  void render();
  view.ready.push(() => void render());
  return box;
}

const fmt = (v: number, step: number) => (v === undefined || Number.isNaN(v) ? '–' : step >= 1 ? String(Math.round(v)) : v.toFixed(2));
