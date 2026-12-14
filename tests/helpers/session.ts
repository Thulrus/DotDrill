/** Builds a synthetic practice session: a frame sequence plus the shots that are really in it. */
import { getTarget, type Pt } from '../../src/targets';
import { applyH } from '../../src/vision/homography';
import type { Frame } from '../../src/vision/detector';
import { compose, defaultPose, renderBase, rng, type Patch } from './synth';

export interface Truth { t: number; page: Pt }

export function syntheticSession(opts: { width?: number; height?: number; fps?: number; seconds?: number; shots?: number; seed?: number; targetId?: string } = {}) {
  const W = opts.width ?? 640, H = opts.height ?? 360, fps = opts.fps ?? 60, seconds = opts.seconds ?? 12, nShots = opts.shots ?? 20;
  const t = getTarget(opts.targetId ?? 'letter-rings');
  const pose = defaultPose(t, W, H, 0.6);
  const base = renderBase({ width: W, height: H, target: t, H: pose, light: 190, ss: 3 });
  const rand = rng(opts.seed ?? 11);
  const nFrames = Math.round(seconds * fps), dt = 1000 / fps;
  // Shots start after 1.5 s (tracking settles), spaced 300-700 ms apart, each lit for 1-3 frames.
  const pulses: { frame: number; len: number; page: Pt; amp: number }[] = [];
  let f = Math.round(1.5 * fps);
  // Keep shots out of the windows with a hand, a held light and the lights dimming (see below).
  const busy = [[3.9, 4.75], [6.9, 8.6], [8.95, 9.15]].map(([a, b]) => [a * fps, b * fps]);
  for (let i = 0; i < nShots; i++) {
    for (const [a, b] of busy) if (f >= a && f < b) f = Math.ceil(b);
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 70;
    pulses.push({ frame: f, len: 1 + Math.floor(rand() * 3), page: { x: t.aim.x + r * Math.cos(a), y: t.aim.y + r * Math.sin(a) }, amp: 250 + rand() * 600 });
    f += Math.round((0.3 + rand() * 0.4) * fps);
  }
  const end = f;
  const truth: Truth[] = pulses.map((p) => ({ t: p.frame * dt, page: p.page }));
  const frames = (function* (): Generator<Frame> {
    for (let i = 0; i < Math.max(nFrames, end + fps); i++) {
      const dots = pulses.filter((p) => i >= p.frame && i < p.frame + p.len).map((p) => {
        const q = applyH(pose, p.page);
        return { x: q.x, y: q.y, amp: p.amp, sigma: 1.3 };
      });
      const patches: Patch[] = [];
      // A hand sweeps across the lower part of the page around 4 s (no shots then).
      const handFrame = i - Math.round(4 * fps);
      if (handFrame >= 0 && handFrame < 40 && !dots.length) patches.push({ x: 150 + handFrame * 9, y: 290, rx: 50, ry: 30, rgb: [175, 125, 105] });
      // A laser held on for 1.5 s (longer than any shot) in the 8-ring at about 7 s.
      const holdFrame = i - Math.round(7 * fps);
      if (holdFrame >= 0 && holdFrame < 1.5 * fps && !dots.length) {
        const q = applyH(pose, { x: t.aim.x - 40, y: t.aim.y + 10 });
        dots.push({ x: q.x, y: q.y, amp: 500, sigma: 1.3 });
      }
      // Room light dims 15 % at 9 s.
      const gain = i >= 9 * fps ? 0.85 : 1;
      yield compose(base, W, H, i * dt, { dots, patches, noise: 4, gain, rand });
    }
  })();
  return { frames, truth, target: t, pose, fps };
}
