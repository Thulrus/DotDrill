// Runs a recorded clip through the detector and prints the shots.
// Usage: npm run replay -- clip.webm [--expected 50] [--laser red|green] [--sensitivity 50] [--lockout 150] [--markers] [--width 640]
import { hasFfmpeg, replayClip } from '../tests/helpers/clip';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && !/^\d+$/.test(a) && a !== 'red' && a !== 'green');
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
if (!file) { console.error('Usage: npm run replay -- clip.webm [--expected N] [--laser red|green] [--sensitivity 0-100] [--lockout ms] [--markers] [--width px]'); process.exit(2); }
if (!hasFfmpeg()) { console.error('ffmpeg and ffprobe are needed on PATH.'); process.exit(2); }
const r = await replayClip(file, {
  laser: (opt('laser') as 'red' | 'green') ?? 'red',
  sensitivity: opt('sensitivity') ? Number(opt('sensitivity')) : undefined,
  lockoutMs: opt('lockout') ? Number(opt('lockout')) : undefined,
  useMarkers: args.includes('--markers'),
  procWidth: opt('width') ? Number(opt('width')) : undefined,
});
for (const [i, s] of r.shots.entries())
  console.log(`${String(i + 1).padStart(3)}  ${(s.t / 1000).toFixed(3)} s  ${s.frames} frame(s)  px ${s.x.toFixed(1)},${s.y.toFixed(1)}${s.page ? `  page ${s.page.x.toFixed(1)},${s.page.y.toFixed(1)} mm` : ''}`);
console.log(`${r.shots.length} shots in ${r.frames} frames (${r.width}x${r.height}); ${r.rejectedLong} long light(s) ignored`);
const exp = opt('expected');
if (exp !== undefined) {
  const ok = r.shots.length === Number(exp);
  console.log(ok ? `PASS: matches expected ${exp}` : `FAIL: expected ${exp}`);
  process.exit(ok ? 0 : 1);
}
