/** Drills: setup with the safety checklist, the live view and the summary. */
import { h, segmented, slider, fmtSec, fmtMm, toast } from '../ui/dom';
import { CameraView, cameraControlsPanel } from '../ui/cameraView';
import { targetFace } from '../ui/targetFace';
import { getSettings, updateSettings } from '../settings';
import { getTarget, targetLabel } from '../targets';
import { Drill } from '../drills';
import { beep, hitSound, unlockAudio } from '../audio';
import { saveSession, newId, drillName, type DrillKind } from '../storage';
import { describeOffset } from '../stats';
import { maxScore } from '../scoring';

const DESCRIPTIONS: Record<DrillKind, string> = {
  free: 'Unlimited shots, no timer. Shows score and group.',
  five: 'Five shots, then your score, group size and offset.',
  draw: 'Beep after a random 2–5 s delay. Fire one shot. Measures time to first shot.',
  par: 'Start beep, then an end beep after the par time. Hits and score inside the par, with splits.',
  zero: 'Aim carefully at the centre with your sights and fire five shots. The group centre becomes your laser correction.',
};

export function trainPage(root: HTMLElement, mode?: string): () => void {
  let s = getSettings();
  let kind: DrillKind = mode === 'zero' ? 'zero' : ((sessionStorage.getItem('dotdrill.drill') as DrillKind) || 'free');
  const view = new CameraView(true);
  let drill: Drill | null = null;
  let wakeLock: WakeLockSentinel | null = null;
  let ticker = 0;
  let startedEpoch = 0;

  // ---------- setup ----------
  const descEl = h('p', { class: 'muted' });
  const paramsEl = h('div');
  const renderParams = () => {
    descEl.textContent = DESCRIPTIONS[kind];
    paramsEl.replaceChildren();
    if (kind === 'par') paramsEl.append(slider('Par time', s.parS, 1, 20, 0.5, ' s', (v) => (s = updateSettings({ parS: v }))));
    if (kind === 'draw') paramsEl.append(
      slider('Shortest delay', s.drawMinS, 1, 10, 0.5, ' s', (v) => (s = updateSettings({ drawMinS: v }))),
      slider('Longest delay', s.drawMaxS, 1, 10, 0.5, ' s', (v) => (s = updateSettings({ drawMaxS: v }))));
  };
  renderParams();

  const checks = ['The firearm is unloaded, and I have checked the chamber and magazine.', 'There is no live ammunition in the room.', 'I am pointing at a safe backstop.'];
  const checkInputs = checks.map(() => h('input', { type: 'checkbox', onchange: () => updateStart() }));
  const statusEl = h('div', { class: 'status-line' });
  const startBtn = h('button', { class: 'btn primary big', disabled: true, onclick: () => begin() }, 'Start drill');
  const camBtn = h('button', { class: 'btn primary', onclick: async () => {
    unlockAudio(); camBtn.disabled = true;
    if (await view.start()) camBtn.remove(); else camBtn.disabled = false;
  } }, 'Start camera');

  const trackingText = (): [string, boolean] => {
    const tr = view.last?.tracking;
    if (!view.engine) return ['Start the camera and point it at the printed target.', false];
    if (!tr || tr.state === 'searching') return ['Looking for the target. Keep all four corner squares in view.', false];
    if (tr.state === 'paused') return [`Corner square${tr.missing.length > 1 ? 's' : ''} ${tr.missing.join(', ')} hidden. Detection is paused.`, false];
    const lv = view.last?.level;
    if (lv != null && lv > 225) return [`Tracking ${targetLabel(getTarget(tr.targetId!))}, but the paper is too bright for the dot to show. Lower the exposure (Camera controls) or dim the lights.`, true];
    return [`Tracking ${targetLabel(getTarget(tr.targetId!))}.`, true];
  };

  function updateStart() {
    const [text, ok] = trackingText();
    statusEl.textContent = text;
    statusEl.className = `status-line ${ok ? 'ok' : 'warn'}`;
    const safe = checkInputs.every((c) => c.checked);
    startBtn.disabled = !(ok && safe);
    startBtn.textContent = !safe ? 'Confirm the safety checks' : !ok ? 'Waiting for the target' : 'Start drill';
  }

  const setup = h('div', { class: 'setup' },
    mode === 'zero' ? h('h2', null, 'Laser zeroing') :
      h('div', null, h('h2', null, 'Drill'), segmented([['free', 'Free'], ['five', '5-shot'], ['draw', 'Draw'], ['par', 'Par time']], kind, (v) => { kind = v; sessionStorage.setItem('dotdrill.drill', v); renderParams(); })),
    descEl, paramsEl,
    h('section', { class: 'card safety' }, h('h2', null, 'Safety first'),
      h('ul', { class: 'checklist' }, ...checks.map((c, i) => h('li', null, h('label', { class: 'check' }, checkInputs[i], h('span', null, c)))))),
  );
  const camPanel = h('details', { class: 'card' }, h('summary', null, 'Camera controls'), cameraControlsPanel(view));

  // ---------- live ----------
  const liveHead = h('div', { class: 'live-head' });
  const faceWrap = h('div', { class: 'face-wrap' });
  const banner = h('div', { class: 'banner', hidden: true });
  const phaseEl = h('div', { class: 'phase' });
  const endBtn = h('button', { class: 'btn', onclick: () => finish('') }, 'End');
  const cancelBtn = h('button', { class: 'btn ghost', onclick: () => { cleanupDrill(); showSetup(); } }, 'Cancel');
  const live = h('div', { class: 'live', hidden: true }, liveHead, phaseEl, banner, faceWrap, h('div', { class: 'row gap center' }, cancelBtn, endBtn));
  const summary = h('div', { class: 'summary', hidden: true });

  const head = h('header', { class: 'page-head' }, h('a', { href: '#/', class: 'back' }, '‹ Home'), h('h1', null, mode === 'zero' ? 'Zero the laser' : 'Train'));
  const camWrap = h('div', { class: 'cam-wrap' }, view.el, h('div', { class: 'row center' }, camBtn));
  root.append(head, setup, camWrap, statusEl, h('div', { class: 'row center' }, startBtn), camPanel, live, summary);

  view.onResult = (r) => {
    if (!drill) return;
    const tr = r.tracking;
    banner.hidden = tr.state === 'tracking';
    banner.textContent = tr.state === 'paused' ? `Detection paused: corner square ${tr.missing.join(', ')} hidden` : 'Detection paused: target lost';
  };
  view.onShot = (shot) => {
    if (!drill || drill.phase === 'done' || !shot.page) return;
    const d = drill.addShot(shot.t, shot.page);
    if (!d) return;
    view.mark(shot.x, shot.y, String(d.n));
    if (!getSettings().muted) hitSound(d.score, maxScore(drill.target));
    renderLive();
    if ((drill.phase as string) === 'done') finish(drill.result);
  };
  const statusTimer = setInterval(() => { if (!drill) updateStart(); }, 300);

  function renderLive() {
    if (!drill) return;
    const t = drill.target;
    const counted = drill.counted();
    const last = drill.shots[drill.shots.length - 1];
    liveHead.replaceChildren(
      h('div', null, h('div', { class: 'muted small' }, drillName(drill.kind)), h('div', { class: 'stat-big' }, `${drill.totalScore()}`, h('span', { class: 'muted small' }, ` / ${counted.length * maxScore(t)}`))),
      h('div', null, h('div', { class: 'muted small' }, 'Shots'), h('div', { class: 'stat-big' }, String(counted.length))),
      h('div', null, h('div', { class: 'muted small' }, drill.kind === 'draw' ? 'Time' : 'Split'), h('div', { class: 'stat-big' }, last?.split != null ? fmtSec(last.split) : '–')),
      h('div', null, h('div', { class: 'muted small' }, 'Last'), h('div', { class: 'stat-big' }, last ? (last.flag ? last.flag : String(last.score)) : '–')),
    );
    faceWrap.replaceChildren(targetFace(t, drill.shots, { mpi: counted.length > 1 ? drill.stats().mpi : null }));
  }

  async function begin() {
    unlockAudio();
    s = getSettings();
    const targetId = view.last?.tracking.targetId;
    if (!targetId) return;
    drill = new Drill(kind, getTarget(targetId), { parS: s.parS, drawMinS: s.drawMinS, drawMaxS: s.drawMaxS, timingOffsetMs: s.timingOffsetMs, poiX: kind === 'zero' ? 0 : s.poiX, poiY: kind === 'zero' ? 0 : s.poiY });
    startedEpoch = Date.now();
    const beeps = drill.start(performance.now());
    for (const b of beeps) {
      const at = b.kind === 'start' ? drill.goAt! : drill.endAt!;
      drill.setBeepTime(b.kind, beep(b.kind, at - performance.now()));
    }
    view.clearMarks();
    try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { wakeLock = null; }
    document.body.classList.add('drill-running');
    setup.hidden = true; startBtn.parentElement!.hidden = true; statusEl.hidden = true; camPanel.hidden = true; summary.hidden = true; live.hidden = false;
    camWrap.classList.add('thumb');
    endBtn.hidden = kind !== 'free';
    renderLive();
    ticker = window.setInterval(() => {
      if (!drill) return;
      const now = performance.now();
      drill.tick(now);
      if (drill.phase === 'done') { finish(drill.result); return; }
      if (drill.kind === 'draw') phaseEl.textContent = drill.phase === 'standby' ? 'Stand by…' : `GO  ${((now - drill.goAt!) / 1000).toFixed(1)} s`;
      else if (drill.kind === 'par') phaseEl.textContent = drill.phase === 'standby' ? 'Stand by…' : `${Math.max(0, (drill.endAt! - now) / 1000).toFixed(1)} s left`;
      else phaseEl.textContent = drill.kind === 'free' ? 'Fire when ready' : `${5 - drill.counted().length} shot${5 - drill.counted().length === 1 ? '' : 's'} left`;
      phaseEl.classList.toggle('go', drill.phase === 'live' && (drill.kind === 'draw' || drill.kind === 'par'));
    }, 50);
  }

  function cleanupDrill() {
    clearInterval(ticker);
    void wakeLock?.release().catch(() => undefined);
    wakeLock = null;
    document.body.classList.remove('drill-running');
  }

  async function finish(result: string) {
    if (!drill) return;
    const d = drill;
    d.finish(performance.now(), result);
    cleanupDrill();
    renderLive();
    drill = null;
    const rec = d.toRecord(newId(), startedEpoch, getSettings().laser);
    if (d.kind !== 'zero' && d.shots.length) await saveSession(rec).catch(() => toast('Could not save the session on this device.'));
    showSummary(d, rec.id);
  }

  function showSummary(d: Drill, id: string) {
    const st = d.stats();
    const counted = d.counted();
    const rows: [string, string][] = [
      ['Score', `${d.totalScore()} / ${counted.length * maxScore(d.target)}`],
      ['Shots counted', `${counted.length}${d.shots.length > counted.length ? ` (${d.shots.length - counted.length} early or late)` : ''}`],
      ['Mean point of impact', describeOffset(st.offset)],
      ['Extreme spread', fmtMm(st.extremeSpread)],
      ['Mean radius', fmtMm(st.meanRadius)],
    ];
    if (d.kind === 'draw') rows.unshift(['Time to first shot', counted[0]?.split != null ? fmtSec(counted[0].split) : '–']);
    if (d.kind === 'par') rows.unshift(['Splits', counted.map((c) => fmtSec(c.split)).join(' · ') || '–']);
    const actions = [
      h('button', { class: 'btn primary', onclick: () => showSetup() }, 'Again'),
      d.kind !== 'zero' && d.shots.length ? h('a', { class: 'btn', href: `#/session/${id}` }, 'Details') : null,
      h('a', { class: 'btn ghost', href: '#/history' }, 'History'),
    ];
    let zeroBox: HTMLElement | null = null;
    const corr = d.kind === 'zero' ? d.zeroCorrection() : null;
    if (corr) {
      zeroBox = h('div', { class: 'card' },
        h('p', null, `Your laser hits ${describeOffset({ x: -corr.x, y: corr.y })} of where the sights point. Correct every later hit by moving it ${moveText(corr.x, -corr.y)}?`),
        h('button', { class: 'btn primary', onclick: () => { updateSettings({ poiX: corr.x, poiY: corr.y }); toast('Correction saved. Change it in Settings.'); } }, 'Apply correction'));
    }
    summary.replaceChildren(
      h('h2', null, d.result || `${drillName(d.kind)} complete`),
      targetFace(d.target, d.shots, { mpi: st.mpi, highlightLast: false }),
      h('dl', { class: 'kv' }, ...rows.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)])),
      zeroBox ?? '',
      h('div', { class: 'row gap center' }, ...actions),
    );
    live.hidden = true; summary.hidden = false; camWrap.hidden = true;
  }

  function showSetup() {
    checkInputs.forEach((c) => (c.checked = false));
    live.hidden = true; summary.hidden = true; setup.hidden = false; statusEl.hidden = false; camPanel.hidden = false;
    startBtn.parentElement!.hidden = false;
    camWrap.classList.remove('thumb'); camWrap.hidden = false;
    view.clearMarks();
    updateStart();
    window.scrollTo({ top: 0 });
  }

  updateStart();
  return () => { clearInterval(statusTimer); cleanupDrill(); view.stop(); };
}

/** "2.6 mm up and 4.4 mm left" for a move of dx right, dy up (mm). */
function moveText(dx: number, dy: number): string {
  const parts: string[] = [];
  if (Math.abs(dy) >= 0.05) parts.push(`${Math.abs(dy).toFixed(1)} mm ${dy > 0 ? 'up' : 'down'}`);
  if (Math.abs(dx) >= 0.05) parts.push(`${Math.abs(dx).toFixed(1)} mm ${dx > 0 ? 'right' : 'left'}`);
  return parts.join(' and ') || 'nowhere';
}
