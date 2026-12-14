/** Phase 0: the detection test. Count laser flashes anywhere in view and record clips as test data. */
import { h, segmented, slider, toggle, download, fmtTime, toast } from '../ui/dom';
import { CameraView, cameraControlsPanel } from '../ui/cameraView';
import { getSettings, updateSettings } from '../settings';
import { unlockAudio, hitSound } from '../audio';
import { DEFAULT_MERGER } from '../vision/shots';

export function testPage(root: HTMLElement): () => void {
  const s = getSettings();
  const view = new CameraView(false);
  let count = 0;
  let resetAt = performance.now();
  let lastShotAt: number | null = null;
  const log: HTMLElement[] = [];

  const countEl = h('div', { class: 'big-count' }, '0');
  const timerEl = h('span', null, '0:00');
  const statsEl = h('div', { class: 'stats mono small' });
  const ignoredEl = h('div', { class: 'small muted' });
  const logEl = h('ol', { class: 'shot-log mono small', reversed: true });
  const trackEl = h('div', { class: 'small' });
  const levelEl = h('div', { class: 'small' });
  const rejectEl = h('div', { class: 'small muted mono' });
  const rejectCounts: Record<string, number> = {};
  view.onResult = (r) => { for (const x of r.rejects) rejectCounts[x.reason] = (rejectCounts[x.reason] ?? 0) + 1; };

  const reset = () => {
    count = 0; resetAt = performance.now(); lastShotAt = null;
    for (const k of Object.keys(rejectCounts)) delete rejectCounts[k];
    countEl.textContent = '0';
    log.length = 0; logEl.replaceChildren();
    view.engine?.reset(); view.clearMarks();
  };

  view.onShot = (shot) => {
    count++;
    countEl.textContent = String(count);
    countEl.classList.remove('flash'); void countEl.offsetWidth; countEl.classList.add('flash');
    view.mark(shot.x, shot.y, String(count));
    if (!getSettings().muted) hitSound(null);
    const gap = lastShotAt === null ? '' : ` +${((shot.t - lastShotAt) / 1000).toFixed(2)} s`;
    lastShotAt = shot.t;
    const page = shot.page ? ` · page ${shot.page.x.toFixed(1)}, ${shot.page.y.toFixed(1)} mm` : '';
    const li = h('li', null, `${fmtTime(shot.t - resetAt)}${gap} · ${shot.frames} frame${shot.frames > 1 ? 's' : ''} · (${shot.x.toFixed(1)}, ${shot.y.toFixed(1)}) px${page}`);
    logEl.prepend(li);
    log.push(li);
    if (log.length > 60) log.shift()?.remove();
  };

  const timer = setInterval(() => {
    timerEl.textContent = fmtTime(performance.now() - resetAt);
    const e = view.engine?.stats;
    if (e) {
      statsEl.textContent = `Video ${e.videoW}×${e.videoH} · ${e.fps} fps measured · processing ${e.procW}×${e.procH} in ${e.procMs.toFixed(1)} ms/frame ${e.worker ? '(worker)' : '(main thread)'} · missed frames ${e.missed} · queue ${e.backlog}`;
      ignoredEl.textContent = `Ignored: ${e.rejectedLong} light${e.rejectedLong === 1 ? '' : 's'} on > ${DEFAULT_MERGER.maxDurationMs / 1000} s · ${e.rejectedLockout} inside lockout · ${e.lightingChanges} lighting change${e.lightingChanges === 1 ? '' : 's'}`;
    }
    const lv = view.last?.level;
    levelEl.textContent = lv == null ? '' : `Paper brightness ${Math.round(lv)} / 255${lv > 225 ? ' – too bright: the dot has no headroom. Lower the exposure or dim the lights.' : lv < 40 ? ' – very dark.' : ''}`;
    levelEl.className = `small ${lv != null && lv > 225 ? 'warn' : 'muted'}`;
    const rc = Object.entries(rejectCounts);
    rejectEl.textContent = rc.length ? `Candidate dots rejected: ${rc.map(([k, v]) => `${k} ${v}`).join(' · ')}` : '';
    const tr = view.last?.tracking;
    trackEl.textContent = !tr || tr.state === 'off' ? '' : tr.state === 'tracking' ? `Tracking ${tr.targetId} (marker fit ${tr.errorPx?.toFixed(1)} px)` :
      tr.state === 'paused' ? `Paused: marker ${tr.missing.join(', ')} hidden` : 'Looking for the target markers…';
  }, 250);

  // Clip recording, for replay and for reporting what the camera sees.
  let rec: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let recStart = 0;
  const recBtn = h('button', { class: 'btn' }, 'Record clip');
  const recInfo = h('span', { class: 'small muted' });
  const recTick = setInterval(() => { if (rec) recInfo.textContent = `Recording ${fmtTime(performance.now() - recStart)}`; }, 500);
  recBtn.onclick = () => {
    if (rec) { rec.stop(); return; }
    const stream = view.cam?.stream;
    if (!stream || typeof MediaRecorder === 'undefined') { toast('Recording is not available in this browser.'); return; }
    const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1', 'video/mp4'];
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
    rec = new MediaRecorder(stream, { mimeType: mimeType || undefined, videoBitsPerSecond: 12_000_000 });
    chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      const type = rec?.mimeType || mimeType || 'video/webm';
      const ext = type.includes('mp4') ? 'mp4' : 'webm';
      const st = getSettings();
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      download(`dotdrill-${stamp}-${st.laser}-s${st.sensitivity}-${count}hits.${ext}`, new Blob(chunks, { type }), type);
      rec = null; recBtn.textContent = 'Record clip'; recBtn.classList.remove('danger');
      recInfo.textContent = 'Saved. The file name includes the hit count shown when you stopped.';
    };
    rec.start(1000);
    recStart = performance.now();
    recBtn.textContent = 'Stop and download'; recBtn.classList.add('danger');
  };

  const startBtn = h('button', { class: 'btn primary', onclick: async () => {
    unlockAudio();
    startBtn.disabled = true;
    if (await view.start()) { startBtn.remove(); reset(); } else startBtn.disabled = false;
  } }, 'Start camera');

  root.append(
    h('header', { class: 'page-head' }, h('a', { href: '#/', class: 'back' }, '‹ Home'), h('h1', null, 'Detection test')),
    h('p', { class: 'lead' }, 'Run this first. Point the camera at the target (or any light wall), dry-fire the laser cartridge, and check every trigger pull is counted once and nothing else is.'),
    view.el,
    h('div', { class: 'row center gap' }, startBtn),
    h('section', { class: 'card counter' },
      h('div', null, countEl, h('div', { class: 'muted' }, 'flashes detected')),
      h('div', { class: 'col gap-s' }, h('div', { class: 'muted small' }, 'Since reset ', timerEl), h('button', { class: 'btn', onclick: reset }, 'Reset'))),
    statsEl, levelEl, trackEl, ignoredEl, rejectEl,
    h('section', { class: 'card' },
      h('h2', null, 'Detection'),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Laser colour'),
        segmented([['red', 'Red'], ['green', 'Green']], s.laser, (v) => { updateSettings({ laser: v }); view.applySettings(); })),
      slider('Sensitivity', s.sensitivity, 0, 100, 1, '', (v) => { updateSettings({ sensitivity: v }); view.applySettings(); }),
      slider('Lockout between shots', s.lockoutMs, 50, 500, 10, ' ms', (v) => { updateSettings({ lockoutMs: v }); view.applySettings(); }),
      toggle('Only count hits on the printed target (track its markers)', false, (v) => { view.setUseMarkers(v); view.clearMarks(); }),
      toggle('Mute hit sound', s.muted, (v) => updateSettings({ muted: v }))),
    h('section', { class: 'card' }, h('h2', null, 'Camera'), cameraControlsPanel(view)),
    h('section', { class: 'card' }, h('h2', null, 'Record a test clip'),
      h('p', { class: 'small muted' }, 'Records the camera feed so the detection can be replayed and checked later (see Replay). Note how many times you pulled the trigger.'),
      h('div', { class: 'row gap' }, recBtn, recInfo)),
    h('section', { class: 'card' }, h('h2', null, 'Shot log'), logEl),
    h('section', { class: 'card' }, h('h2', null, 'Pass criteria'),
      h('ul', { class: 'checklist' },
        h('li', null, h('label', { class: 'check' }, h('input', { type: 'checkbox' }), h('span', null, 'At least 48 of 50 trigger pulls detected'))),
        h('li', null, h('label', { class: 'check' }, h('input', { type: 'checkbox' }), h('span', null, 'No false hits in 5 minutes of idle viewing in normal room light'))),
        h('li', null, h('label', { class: 'check' }, h('input', { type: 'checkbox' }), h('span', null, 'No pull counted twice')))),
      h('p', { class: 'small muted' }, 'If a criterion fails, record a clip of it and note what you see: missed pulses, a washed-out dot, or false triggers. Try "Lock focus…" and a lower exposure first; a darker image makes the dot stand out.')),
  );

  return () => { clearInterval(timer); clearInterval(recTick); if (rec) rec.stop(); view.stop(); };
}
