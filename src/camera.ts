/** Rear camera access and the manual controls a device exposes (feature-detected). */

export interface CameraHandle {
  stream: MediaStream;
  track: MediaStreamTrack;
  stop(): void;
}

export async function openCamera(video: HTMLVideoElement, deviceId?: string): Promise<CameraHandle> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser has no camera access (it needs HTTPS and a modern browser).');
  const base: MediaTrackConstraints = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } };
  const video_: MediaTrackConstraints = deviceId ? { ...base, deviceId: { exact: deviceId } } : { ...base, facingMode: { ideal: 'environment' } };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: video_, audio: false });
  } catch (e) {
    if (deviceId) stream = await navigator.mediaDevices.getUserMedia({ video: { ...base, facingMode: { ideal: 'environment' } }, audio: false });
    else throw e;
  }
  const track = stream.getVideoTracks()[0];
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.srcObject = stream;
  await video.play().catch(() => undefined);
  if (!video.videoWidth) await new Promise<void>((r) => video.addEventListener('loadedmetadata', () => r(), { once: true }));
  return { stream, track, stop: () => { stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; } };
}

export async function listCameras(): Promise<MediaDeviceInfo[]> {
  const all = await navigator.mediaDevices?.enumerateDevices?.() ?? [];
  return all.filter((d) => d.kind === 'videoinput');
}

/** Capabilities and settings the spec types do not all include yet. */
type Caps = Record<string, unknown> & { [k: string]: { min?: number; max?: number; step?: number } | string[] | boolean | unknown };

export interface Control {
  key: string;
  label: string;
  kind: 'select' | 'range' | 'toggle';
  options?: string[];
  min?: number; max?: number; step?: number;
  value: string | number | boolean | undefined;
  unit?: string;
}

const LABELS: Record<string, [string, string?]> = {
  exposureMode: ['Exposure mode'], exposureTime: ['Exposure time', '×100 µs'], exposureCompensation: ['Exposure compensation', 'EV'],
  iso: ['ISO'], focusMode: ['Focus mode'], focusDistance: ['Focus distance', 'm'], whiteBalanceMode: ['White balance'],
  colorTemperature: ['Colour temperature', 'K'], torch: ['Torch'], zoom: ['Zoom', '×'], brightness: ['Brightness'], contrast: ['Contrast'],
};

export function cameraControls(track: MediaStreamTrack): Control[] {
  const caps = (track.getCapabilities?.() ?? {}) as Caps;
  const set = track.getSettings() as Record<string, unknown>;
  const out: Control[] = [];
  for (const key of Object.keys(LABELS)) {
    const c = caps[key];
    if (c === undefined) continue;
    const [label, unit] = LABELS[key];
    if (Array.isArray(c)) {
      if (c.length) out.push({ key, label, kind: 'select', options: c as string[], value: set[key] as string });
    } else if (key === 'torch') {
      out.push({ key, label, kind: 'toggle', value: Boolean(set.torch) });
    } else if (typeof c === 'object' && c && 'max' in c) {
      const r = c as { min: number; max: number; step?: number };
      if (r.max > r.min) out.push({ key, label, kind: 'range', min: r.min, max: r.max, step: r.step || (r.max - r.min) / 100, value: set[key] as number, unit });
    } else if (typeof c === 'boolean' || c === true) {
      out.push({ key, label, kind: 'toggle', value: Boolean(set[key]) });
    }
  }
  return out;
}

export async function applyControl(track: MediaStreamTrack, key: string, value: unknown): Promise<void> {
  const c: Record<string, unknown> = { [key]: value };
  // Manual values need the matching mode on most devices.
  if (key === 'exposureTime' || key === 'iso') c.exposureMode = 'manual';
  if (key === 'focusDistance') c.focusMode = 'manual';
  if (key === 'colorTemperature') c.whiteBalanceMode = 'manual';
  await track.applyConstraints({ advanced: [c as MediaTrackConstraintSet] });
}

/**
 * Biases auto exposure by ev stops (negative = darker) where the browser exposes exposure compensation,
 * leaving auto exposure running. Returns the value applied, or null when the camera does not support it.
 */
export async function applyExposureBias(track: MediaStreamTrack, ev: number): Promise<number | null> {
  const ec = (track.getCapabilities?.() as Caps | undefined)?.exposureCompensation as { min: number; max: number } | undefined;
  if (!ec || typeof ec.min !== 'number' || typeof ec.max !== 'number') return null;
  const v = Math.min(ec.max, Math.max(ec.min, ev));
  try {
    await track.applyConstraints({ advanced: [{ exposureMode: 'continuous', exposureCompensation: v } as MediaTrackConstraintSet] });
  } catch {
    try { await track.applyConstraints({ advanced: [{ exposureCompensation: v } as MediaTrackConstraintSet] }); } catch { return null; }
  }
  return v;
}

/**
 * Where the device allows it: lock focus and white balance at their current values and lower the
 * exposure, so the laser dot stands out from the paper. Returns what was done.
 */
export async function lockForLaser(track: MediaStreamTrack): Promise<string[]> {
  const caps = (track.getCapabilities?.() ?? {}) as Caps;
  const set = track.getSettings() as Record<string, number | string>;
  const done: string[] = [];
  const has = (k: string, v?: string) => k in caps && (v === undefined || (Array.isArray(caps[k]) && (caps[k] as string[]).includes(v)));
  const tryApply = async (c: Record<string, unknown>, msg: string) => {
    try { await track.applyConstraints({ advanced: [c as MediaTrackConstraintSet] }); done.push(msg); } catch { /* unsupported combination */ }
  };
  if (has('focusMode', 'manual') && typeof set.focusDistance === 'number') await tryApply({ focusMode: 'manual', focusDistance: set.focusDistance }, 'Focus locked');
  else if (has('focusMode', 'single-shot')) await tryApply({ focusMode: 'single-shot' }, 'Focus locked (single shot)');
  if (has('whiteBalanceMode', 'manual') && typeof set.colorTemperature === 'number') await tryApply({ whiteBalanceMode: 'manual', colorTemperature: set.colorTemperature }, 'White balance locked');
  const ec = caps.exposureCompensation as { min: number; max: number } | undefined;
  if (ec && ec.min < 0) {
    const v = Math.max(ec.min, -1.5);
    await tryApply({ exposureCompensation: v }, `Exposure compensation ${v} EV`);
  } else if (has('exposureMode', 'manual') && typeof set.exposureTime === 'number') {
    const et = caps.exposureTime as { min: number; max: number } | undefined;
    const v = Math.max(et?.min ?? 1, set.exposureTime / 3);
    await tryApply({ exposureMode: 'manual', exposureTime: v }, `Exposure time lowered to ${Math.round(v)}`);
  }
  if (!done.length) done.push('This camera exposes no manual controls to the browser. Dim the room lights instead.');
  return done;
}

export function describeTrack(track: MediaStreamTrack): string {
  const s = track.getSettings();
  return `${s.width ?? '?'}×${s.height ?? '?'} @ ${s.frameRate ? Math.round(s.frameRate) : '?'} fps (reported)`;
}
