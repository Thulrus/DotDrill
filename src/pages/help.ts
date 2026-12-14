import { h } from '../ui/dom';

export function helpPage(root: HTMLElement): void {
  const sec = (title: string, ...items: string[]) => h('section', { class: 'card' }, h('h2', null, title), h('ul', null, ...items.map((i) => h('li', null, i))));
  root.append(
    h('header', { class: 'page-head' }, h('a', { href: '#/', class: 'back' }, '‹ Home'), h('h1', null, 'Setup guide')),
    sec('1. Print and hang the target',
      'Print a target from "Print a target" at 100% scale and check the 100 mm bar.',
      'Tape it flat on a wall or backstop at aiming height, in a spot with nothing behind it you would not point a firearm at.'),
    sec('2. Place the phone',
      'Put the phone on a stand or tripod 40–100 cm from the target, off to one side or below your line of fire, so the page fills most of the picture.',
      'All four black corner squares must be fully in view. An angled view is fine: the app corrects for perspective.',
      'Do not hold the phone. It must not move during a drill; if it does, the app re-measures the target automatically.',
      'Plug the phone in for long sessions: the screen stays on during drills.'),
    sec('3. Light',
      'Normal room light is fine. Avoid sunlight or a lamp shining on the target, and avoid glare on the paper.',
      'The darker the paper looks on screen, the brighter the laser dot stands out. Where the browser allows it (Chrome on Android usually does), DotDrill starts the camera one stop darker and leaves auto exposure on, so it still adapts to the room. Change it with Exposure compensation in the camera controls; your choice is kept. Without that control, dim the lights a little.',
      'Do not let lights flicker or switch during a drill; a sudden change pauses detection for a moment.'),
    sec('4. Check detection',
      'Open the Detection test, dry-fire 50 times and check the count. Then leave it watching for 5 minutes without firing: the count should stay at 0.',
      'If shots are missed: raise Sensitivity, lower the exposure, move the phone closer, or set the processing resolution higher in Settings.',
      'If there are false hits: lower Sensitivity, keep hands and shadows off the target, and check nothing red or shiny is moving in view.',
      'If one pull counts twice: raise the lockout.'),
    sec('5. Zero the laser (optional)',
      'If your laser does not hit where the sights point, use Settings › Zero the laser: aim carefully at the centre and fire five shots. The app applies the offset to every later hit.'),
    sec('Troubleshooting',
      '"Looking for the target": a corner square is cut off, blurred, too small or washed out by glare. Move closer or change the angle.',
      'Camera will not start: the page must be opened over HTTPS (GitHub Pages is), and camera permission must be allowed for the site.',
      'iPhone and iPad: Safari offers few manual camera controls, so lighting matters more there.',
      'Draw times look slow: the camera and the speaker add a small delay. Set a timing offset in Settings.'),
    h('p', { class: 'safety-note' }, 'This app is for dry-fire practice with a laser training cartridge only. Never use it with live ammunition.'),
  );
}
