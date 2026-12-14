// End-to-end check of the built app in Chromium with a fake webcam.
// 1. npx tsx scripts/e2e/make-fake-camera.ts   (writes scratch/fake-camera.y4m)
// 2. npm run build && npx vite preview --port 4173 --strictPort   (in another terminal)
// 3. node scripts/e2e/run.mjs   (CHROME_PATH=/path/to/chrome to use a specific browser)
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const base = process.env.E2E_URL ?? 'http://localhost:4173/';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${resolve('scratch/fake-camera.y4m')}`, '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failed++; };

// Detection test page: the fake feed has 10 pulses per 12 s loop.
await page.goto(base + '#/test');
await page.click('button:has-text("Start camera")');
await page.waitForTimeout(12300);
const count = Number(await page.textContent('.big-count'));
check(count >= 9 && count <= 11, `detection test counted ${count} flashes in one loop (10 expected)`);

// Training: tracking gates the start button, a free drill scores hits and is saved.
await page.goto(base + '#/train');
await page.click('button:has-text("Start camera")');
await page.waitForTimeout(1500);
check((await page.textContent('.status-line')).includes('Tracking'), 'target tracked');
check(await page.isDisabled('button.big'), 'start disabled until the safety checks are ticked');
for (const cb of await page.$$('.safety input[type=checkbox]')) await cb.check();
await page.waitForTimeout(400);
check(!(await page.isDisabled('button.big')), 'start enabled after the safety checks');
await page.click('button.big');
await page.waitForTimeout(6000);
await page.click('button:has-text("End")');
await page.waitForTimeout(600);
const summary = await page.textContent('.summary dl');
const shots = Number(/Shots counted(\d+)/.exec(summary)?.[1] ?? 0);
check(shots >= 4 && shots <= 7, `free drill counted ${shots} shots in 6 s`);
await page.goto(base + '#/history');
await page.waitForTimeout(500);
check((await page.$$('.list-item')).length >= 1, 'session saved to history');

const pdf = await page.request.get(base + 'targets/letter-rings.pdf');
check(pdf.status() === 200, 'printable PDF served');
check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join('; ')}` : ''}`);
await browser.close();
process.exit(failed ? 1 : 0);
