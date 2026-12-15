import { h, segmented, slider, toggle, toast } from '../ui/dom';
import { getSettings, updateSettings, DEFAULT_SETTINGS } from '../settings';
import { TARGETS, targetLabel } from '../targets';

export function settingsPage(root: HTMLElement): void {
  const s = getSettings();
  const num = (label: string, value: number, step: number, unit: string, on: (v: number) => void, help?: string) => {
    const input = h('input', { type: 'number', step: String(step), value: String(value), inputmode: 'decimal' });
    input.addEventListener('change', () => { const v = Number(input.value); if (Number.isFinite(v)) on(v); });
    return h('label', { class: 'field' }, h('span', { class: 'field-label' }, `${label} (${unit})`), input, help ? h('span', { class: 'muted small' }, help) : null);
  };
  root.append(
    h('header', { class: 'page-head' }, h('a', { href: '#/', class: 'back' }, '‹ Home'), h('h1', null, 'Settings')),
    h('section', { class: 'card' }, h('h2', null, 'Laser and detection'),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Laser colour'), segmented([['red', 'Red'], ['green', 'Green']], s.laser, (v) => updateSettings({ laser: v }))),
      slider('Sensitivity', s.sensitivity, 0, 100, 1, '', (v) => updateSettings({ sensitivity: v })),
      slider('Lockout between shots', s.lockoutMs, 50, 500, 10, ' ms', (v) => updateSettings({ lockoutMs: v })),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Processing resolution'),
        segmented([['480', '480'], ['640', '640'], ['960', '960'], ['1280', '1280']], String(s.procWidth) as '640', (v) => updateSettings({ procWidth: Number(v) })),
        h('span', { class: 'muted small' }, 'Width frames are scaled to for detection. Higher finds smaller dots but needs a faster phone.')),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Target'),
        (() => {
          const sel = h('select', { onchange: () => updateSettings({ targetId: sel.value }) },
            h('option', { value: 'auto', selected: s.targetId === 'auto' }, 'Recognise automatically'),
            ...(['classic', 'fun'] as const).map((g) => h('optgroup', { label: g === 'classic' ? 'Rings' : 'Fun' },
              ...TARGETS.filter((t) => t.group === g).map((t) => h('option', { value: t.id, selected: s.targetId === t.id }, targetLabel(t))))));
          return sel;
        })()),
      toggle('Mute the sound on each hit (drill beeps still play)', s.muted, (v) => updateSettings({ muted: v })),
      h('details', null, h('summary', null, 'Advanced'),
        num('Smallest dot', s.minArea, 1, 'pixels', (v) => updateSettings({ minArea: Math.max(1, Math.round(v)) })),
        num('Largest dot', s.maxAreaFrac * 100, 0.05, '% of frame', (v) => updateSettings({ maxAreaFrac: Math.max(0.0001, v / 100) })),
        toggle('Require laser colour in each dot', s.requireColor, (v) => updateSettings({ requireColor: v })))),
    h('section', { class: 'card' }, h('h2', null, 'Calibration'),
      num('Timing offset', s.timingOffsetMs, 5, 'ms', (v) => updateSettings({ timingOffsetMs: v }),
        'Subtracted from times measured from a beep (draw and par), to remove the delay between the beep and the camera. Start at 0. If your draw times read consistently slow next to a shot timer, enter the difference.'),
      num('Point-of-impact correction, horizontal', s.poiX, 0.5, 'mm, + moves hits right', (v) => updateSettings({ poiX: v })),
      num('Point-of-impact correction, vertical', -s.poiY, 0.5, 'mm, + moves hits up', (v) => updateSettings({ poiY: -v })),
      h('p', { class: 'muted small' }, 'For a laser that is not aligned with the sights. The easiest way to set it is to zero the laser.'),
      h('div', { class: 'row gap wrap' },
        h('a', { class: 'btn', href: '#/train/zero' }, 'Zero the laser'),
        h('button', { class: 'btn ghost', onclick: () => { updateSettings({ poiX: 0, poiY: 0 }); toast('Correction cleared.'); location.reload(); } }, 'Clear correction'))),
    h('section', { class: 'card' }, h('h2', null, 'Reset'),
      h('button', { class: 'btn ghost', onclick: () => { if (confirm('Restore all settings to their defaults?')) { updateSettings({ ...DEFAULT_SETTINGS }); location.reload(); } } }, 'Restore defaults')),
  );
}
