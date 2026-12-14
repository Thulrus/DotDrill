import { h, svg, download } from '../ui/dom';
import { TARGETS, type TargetDef } from '../targets';
import { printableSvg } from '../targets/svg';

function printTarget(t: TargetDef) {
  const sheet = h('div', { id: 'print-sheet' });
  sheet.append(svg(printableSvg(t)));
  const style = h('style', { id: 'print-page-size' }, `@page { size: ${t.paper.width}mm ${t.paper.height}mm; margin: 0; }`);
  document.getElementById('print-sheet')?.remove();
  document.getElementById('print-page-size')?.remove();
  document.body.append(sheet);
  document.head.append(style);
  const done = () => { sheet.remove(); style.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 50);
}

export function printPage(root: HTMLElement): void {
  const base = import.meta.env.BASE_URL;
  root.append(
    h('header', { class: 'page-head' }, h('a', { href: '#/', class: 'back' }, '‹ Home'), h('h1', null, 'Print a target')),
    h('p', { class: 'lead' }, 'Print on plain white paper at 100% ("Actual size"), with no "fit to page". Then measure the check bar at the bottom: it must be 100 mm long. The PDF is the most reliable way to get true size.'),
    h('div', { class: 'targets' }, ...TARGETS.map((t) => h('section', { class: 'card target-card' },
      h('div', { class: 'thumb-paper' }, svg(printableSvg(t))),
      h('div', null,
        h('h2', null, t.name), h('p', { class: 'muted small' }, t.description),
        h('p', { class: 'muted small' }, `Paper: ${t.paper.name} · markers ${t.markers.map((m) => m.id).join(', ')}`),
        h('div', { class: 'row gap wrap' },
          h('a', { class: 'btn primary', href: `${base}targets/${t.id}.pdf`, download: `dotdrill-${t.id}.pdf` }, 'PDF'),
          h('button', { class: 'btn', onclick: () => download(`dotdrill-${t.id}.svg`, printableSvg(t), 'image/svg+xml') }, 'SVG'),
          h('button', { class: 'btn ghost', onclick: () => printTarget(t) }, 'Print from browser')))))),
    h('section', { class: 'card' }, h('h2', null, 'Tips'), h('ul', null,
      h('li', null, 'Matte paper works best. Glossy paper throws glare back at the camera.'),
      h('li', null, 'Tape the page flat to a wall or backstop at your aiming height. Curled corners bend the coordinates.'),
      h('li', null, 'The app tells the targets apart by their corner squares, so any of them can be used without changing settings.'))),
  );
}
