// Writes scratch/fake-camera.y4m: 12 s of a printed target in perspective with 10 red laser pulses, for
// Chrome's fake webcam. Run: npx tsx scripts/e2e/make-fake-camera.ts
import { mkdirSync } from 'node:fs';
mkdirSync('scratch', { recursive: true });
import { openSync, writeSync, closeSync, writeFileSync } from 'node:fs';
import { getTarget } from '../../src/targets';
import { applyH } from '../../src/vision/homography';
import { compose, defaultPose, renderBase, rng } from '../../tests/helpers/synth';
const W = 640, H = 360, fps = 30, seconds = 12;
const t = getTarget('letter-rings');
const pose = defaultPose(t, W, H, 0.6);
const base = renderBase({ width: W, height: H, target: t, H: pose, light: 185, ss: 3 });
const rand = rng(5);
const pulses = [] as { frame: number; page: { x: number; y: number } }[];
for (let i = 0; i < 10; i++) pulses.push({ frame: Math.round((1.5 + i * 1.0) * fps), page: { x: t.aim.x + (rand() - 0.5) * 100, y: t.aim.y + (rand() - 0.5) * 100 } });
writeFileSync('scratch/fake-camera-truth.json', JSON.stringify(pulses));
const fd = openSync('scratch/fake-camera.y4m', 'w');
writeSync(fd, `YUV4MPEG2 W${W} H${H} F${fps}:1 Ip A1:1 C420jpeg\n`);
for (let i = 0; i < seconds * fps; i++) {
  const dots = pulses.filter((p) => i === p.frame || i === p.frame + 1).map((p) => { const q = applyH(pose, p.page); return { x: q.x, y: q.y, amp: i === p.frame ? 700 : 300, sigma: 1.4 }; });
  const f = compose(base, W, H, 0, { dots, noise: 3, rand });
  const Y = Buffer.alloc(W * H), U = Buffer.alloc((W / 2) * (H / 2)), V = Buffer.alloc((W / 2) * (H / 2));
  for (let p = 0; p < W * H; p++) { const r = f.data[p * 4], g = f.data[p * 4 + 1], b = f.data[p * 4 + 2]; Y[p] = Math.max(0, Math.min(255, 0.299 * r + 0.587 * g + 0.114 * b)); }
  for (let y = 0; y < H / 2; y++) for (let x = 0; x < W / 2; x++) {
    let r = 0, g = 0, b = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const k = ((2 * y + dy) * W + 2 * x + dx) * 4; r += f.data[k]; g += f.data[k + 1]; b += f.data[k + 2]; }
    r /= 4; g /= 4; b /= 4;
    U[y * (W / 2) + x] = Math.max(0, Math.min(255, 128 - 0.168736 * r - 0.331264 * g + 0.5 * b));
    V[y * (W / 2) + x] = Math.max(0, Math.min(255, 128 + 0.5 * r - 0.418688 * g - 0.081312 * b));
  }
  writeSync(fd, 'FRAME\n'); writeSync(fd, Y); writeSync(fd, U); writeSync(fd, V);
}
closeSync(fd);
console.log('done');
