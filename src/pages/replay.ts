/** Replays a recorded clip through the same detector and reports what it finds. */
import { h, toggle, fmtTime, segmented } from '../ui/dom';
import { Engine } from '../engine';
import { getSettings } from '../settings';
import { pipelineConfig } from '../ui/cameraView';

export function replayPage(root: HTMLElement): () => void {
  const video = h('video', { muted: true, playsinline: true, controls: false, class: 'replay-video' });
  const file = h('input', { type: 'file', accept: 'video/*' });
  const expected = h('input', { type: 'number', min: '0', placeholder: 'e.g. 50', inputmode: 'numeric' });
  const out = h('div', { class: 'card' });
  const progress = h('div', { class: 'muted small' });
  let useMarkers = false;
  let rate = '0.25';
  let engine: Engine | null = null;
  let url = '';

  const run = async () => {
    const f = file.files?.[0];
    if (!f) { out.textContent = 'Choose a clip first.'; return; }
    engine?.dispose();
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(f);
    video.src = url;
    await new Promise((r) => video.addEventListener('loadedmetadata', r, { once: true }));
    const s = getSettings();
    engine = new Engine(video, { ...pipelineConfig(s, useMarkers) }, s.procWidth, 'media');
    const shots: { t: number; frames: number }[] = [];
    engine.onShot = (sh) => shots.push({ t: sh.t, frames: sh.frames });
    video.playbackRate = Number(rate);
    engine.start();
    out.replaceChildren(h('p', null, 'Replaying…'));
    const tick = setInterval(() => { progress.textContent = `${fmtTime(video.currentTime * 1000)} / ${fmtTime(video.duration * 1000)} · ${shots.length} shots · missed frames ${engine?.stats.missed ?? 0}`; }, 200);
    await video.play();
    await new Promise((r) => video.addEventListener('ended', r, { once: true }));
    await engine.drain();
    clearInterval(tick);
    const e = engine.stats;
    const exp = expected.value === '' ? null : Number(expected.value);
    out.replaceChildren(
      h('h2', null, `${shots.length} shot${shots.length === 1 ? '' : 's'} detected`),
      exp === null ? '' : h('p', { class: shots.length === exp ? 'ok' : 'warn' }, shots.length === exp ? `Matches the expected ${exp}.` : `Expected ${exp}: ${shots.length > exp ? `${shots.length - exp} extra` : `${exp - shots.length} missed`}.`),
      h('p', { class: 'muted small' }, `Ignored: ${e.rejectedLong} long light(s), ${e.rejectedLockout} inside lockout, ${e.lightingChanges} lighting change(s). Frames the browser skipped: ${e.missed}${e.missed ? ' (replay slower to process every frame)' : ''}.`),
      h('ol', { class: 'mono small' }, ...shots.map((s) => h('li', null, `${(s.t / 1000).toFixed(3)} s · ${s.frames} frame(s)`))),
    );
  };

  root.append(
    h('header', { class: 'page-head' }, h('a', { href: '#/', class: 'back' }, '‹ Home'), h('h1', null, 'Replay a clip')),
    h('p', { class: 'lead' }, 'Runs a recorded clip through the detector with your current settings, so you can compare settings or check a clip against the number of trigger pulls you made.'),
    h('section', { class: 'card' },
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Clip'), file),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Expected shots (optional)'), expected),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Playback speed'), segmented([['0.25', '¼×'], ['0.5', '½×'], ['1', '1×']], rate, (v) => (rate = v)),
        h('span', { class: 'muted small' }, 'Slower playback makes sure every frame is processed.')),
      toggle('Track the target markers (count only hits on the target)', false, (v) => (useMarkers = v)),
      h('button', { class: 'btn primary', onclick: () => void run() }, 'Run')),
    video, progress, out,
  );
  return () => { engine?.dispose(); video.pause(); if (url) URL.revokeObjectURL(url); };
}
