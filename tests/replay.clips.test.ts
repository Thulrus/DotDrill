/**
 * Replay harness for recorded clips. Put a clip in test-data/clips/ with a sidecar JSON of the same name:
 *   my-clip.webm + my-clip.json  {"expectedHits": 50, "laser": "red", "sensitivity": 50, "useMarkers": false}
 * Each clip is decoded with ffmpeg and run through the detector; the hit count must match.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hasFfmpeg, replayClip, type ClipOptions } from './helpers/clip';

const dir = 'test-data/clips';
const clips = existsSync(dir) ? readdirSync(dir).filter((f) => /\.(webm|mp4|mov|mkv)$/i.test(f) && existsSync(join(dir, f.replace(/\.[^.]+$/, '.json')))) : [];
const ff = hasFfmpeg();

describe('replay harness: recorded clips', () => {
  it.skipIf(!ff || clips.length === 0)('has clips and ffmpeg', () => expect(clips.length).toBeGreaterThan(0));
  for (const clip of clips) {
    it.skipIf(!ff)(clip, async () => {
      const meta = JSON.parse(readFileSync(join(dir, clip.replace(/\.[^.]+$/, '.json')), 'utf8')) as ClipOptions & { expectedHits: number; tolerance?: number };
      const r = await replayClip(join(dir, clip), meta);
      expect(Math.abs(r.shots.length - meta.expectedHits), `${r.shots.length} detected, ${meta.expectedHits} expected`).toBeLessThanOrEqual(meta.tolerance ?? 0);
    });
  }
});
