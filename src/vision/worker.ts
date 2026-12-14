/// <reference lib="webworker" />
import { Pipeline, type PipelineConfig } from './pipeline';
import type { Frame } from './detector';

export type WorkerIn =
  | { type: 'config'; cfg: Partial<PipelineConfig> }
  | { type: 'reset' }
  | { type: 'frame'; seq: number; frame: Frame; markerFrame: Frame | null };

const pipe = new Pipeline({ autoMarkers: false });

self.onmessage = (e: MessageEvent<WorkerIn>) => {
  const m = e.data;
  if (m.type === 'config') pipe.configure(m.cfg);
  else if (m.type === 'reset') pipe.reset();
  else if (m.type === 'frame') {
    const r = pipe.process(m.frame, m.markerFrame);
    (self as unknown as Worker).postMessage({ type: 'result', seq: m.seq, r, rejectedLong: pipe.merger.rejectedLong, rejectedLockout: pipe.merger.rejectedLockout });
  }
};
