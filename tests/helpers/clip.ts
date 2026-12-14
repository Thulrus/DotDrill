/** Decodes a video clip with ffmpeg and runs it through the detection pipeline, frame by frame. */
import { spawn, execFileSync } from 'node:child_process';
import { Pipeline, type PipelineConfig, type PipelineShot } from '../../src/vision/pipeline';
import { DEFAULT_DETECTOR, type LaserColor } from '../../src/vision/detector';
import { DEFAULT_MERGER } from '../../src/vision/shots';

export interface ClipOptions {
  laser?: LaserColor;
  sensitivity?: number;
  lockoutMs?: number;
  useMarkers?: boolean;
  procWidth?: number;
}

export function hasFfmpeg(): boolean {
  try { execFileSync('ffprobe', ['-version'], { stdio: 'ignore' }); execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; }
}

export async function replayClip(path: string, o: ClipOptions = {}): Promise<{ shots: PipelineShot[]; frames: number; width: number; height: number; rejectedLong: number }> {
  const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', path]).toString());
  const sw = info.streams[0].width as number, sh = info.streams[0].height as number;
  const W = Math.min(o.procWidth ?? 640, sw), H = Math.round((sh * W) / sw / 2) * 2;
  // Frame timestamps: clips from phones often have a variable frame rate.
  const times = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'frame=best_effort_timestamp_time', '-of', 'csv=p=0', path], { maxBuffer: 1 << 26 })
    .toString().trim().split('\n').map((l) => Number.parseFloat(l) * 1000);
  const cfg: Partial<PipelineConfig> = {
    useMarkers: o.useMarkers ?? false,
    autoMarkers: true,
    detector: { ...DEFAULT_DETECTOR, laser: o.laser ?? 'red', sensitivity: o.sensitivity ?? DEFAULT_DETECTOR.sensitivity },
    merger: { ...DEFAULT_MERGER, lockoutMs: o.lockoutMs ?? DEFAULT_MERGER.lockoutMs },
  };
  const pipe = new Pipeline(cfg);
  const shots: PipelineShot[] = [];
  const size = W * H * 4;
  let buf: Buffer = Buffer.alloc(0);
  let n = 0;
  const ff = spawn('ffmpeg', ['-v', 'error', '-i', path, '-vf', `scale=${W}:${H}:flags=area`, '-fps_mode', 'passthrough', '-pix_fmt', 'rgba', '-f', 'rawvideo', 'pipe:1']);
  await new Promise<void>((resolve, reject) => {
    ff.stdout.on('data', (chunk: Buffer) => {
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      while (buf.length >= size) {
        const data = new Uint8ClampedArray(size);
        data.set(buf.subarray(0, size));
        buf = buf.subarray(size);
        const t = Number.isFinite(times[n]) ? times[n] : n * (1000 / 30);
        shots.push(...pipe.process({ width: W, height: H, data, t }).shots);
        n++;
      }
    });
    ff.on('error', reject);
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`))));
  });
  shots.push(...pipe.flush());
  return { shots, frames: n, width: W, height: H, rejectedLong: pipe.merger.rejectedLong };
}
