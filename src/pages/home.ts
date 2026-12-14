import { h } from '../ui/dom';
import { installPrompt } from '../pwa';

export function homePage(root: HTMLElement): void {
  const install = installPrompt();
  const tile = (href: string, title: string, text: string, cls = '') => h('a', { class: `tile ${cls}`, href }, h('strong', null, title), h('span', null, text));
  root.append(
    h('header', { class: 'hero' },
      h('img', { src: `${import.meta.env.BASE_URL}icons/icon.svg`, alt: '', width: 64, height: 64 }),
      h('div', null, h('h1', null, 'DotDrill'), h('p', { class: 'muted' }, 'Laser dry-fire trainer. Your camera watches a printed target and scores every hit. Video never leaves this device.'))),
    h('nav', { class: 'tiles' },
      tile('#/train', 'Train', 'Free practice, five-shot groups, draw and par-time drills.', 'primary'),
      tile('#/test', 'Detection test', 'Start here: check the camera sees every laser flash.'),
      tile('#/print', 'Print a target', 'Letter or A4, with the corner squares the camera tracks.'),
      tile('#/history', 'History', 'Past sessions, trends and export.'),
      tile('#/settings', 'Settings', 'Laser colour, sensitivity and calibration.'),
      tile('#/help', 'Setup guide', 'Phone placement, lighting and troubleshooting.'),
      tile('#/replay', 'Replay a clip', 'Run a recorded clip through the detector.'),
    ),
    install ?? "",
    h('p', { class: 'safety-note' }, 'Dry fire only. Every time: unload and check, keep all live ammunition out of the room, and point at a safe backstop.'),
  );
}
