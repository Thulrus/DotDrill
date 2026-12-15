/** Beeps and hit sounds via Web Audio, with times mapped onto performance.now() for drill timing. */
let ctx: AudioContext | null = null;

function audio(): AudioContext {
  if (!ctx) ctx = new AudioContext({ latencyHint: 'interactive' });
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Call from a user gesture (tap) so later beeps are allowed to play. */
export function unlockAudio(): void {
  const c = audio();
  const o = c.createOscillator(), g = c.createGain();
  g.gain.value = 0;
  o.connect(g).connect(c.destination);
  o.start(); o.stop(c.currentTime + 0.01);
}

/** performance.now() time at which audio scheduled for context time ct will leave the speaker. */
function perfTimeOf(c: AudioContext, ct: number): number {
  const ts = c.getOutputTimestamp?.();
  if (ts && ts.performanceTime && ts.contextTime !== undefined && ts.performanceTime > 0) return ts.performanceTime + (ct - ts.contextTime) * 1000;
  return performance.now() + (ct - c.currentTime) * 1000 + ((c.outputLatency || 0) + (c.baseLatency || 0)) * 1000;
}

function tone(freq: number, dur: number, at: number, vol = 0.5, type: OscillatorType = 'square'): void {
  const c = audio();
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.004);
  g.gain.setValueAtTime(vol, at + dur - 0.01);
  g.gain.linearRampToValueAtTime(0, at + dur);
  o.connect(g).connect(c.destination);
  o.start(at); o.stop(at + dur + 0.02);
}

export type BeepKind = 'start' | 'end' | 'ready';

/**
 * Schedules a beep delayMs from now. Returns the performance.now() time its onset reaches the speaker
 * (output latency included where the browser reports it), for timing shots against it.
 */
export function beep(kind: BeepKind, delayMs = 0): number {
  const c = audio();
  const at = c.currentTime + Math.max(0, delayMs) / 1000 + 0.03;
  if (kind === 'start') tone(1760, 0.18, at, 0.6);
  else if (kind === 'end') { tone(880, 0.25, at, 0.6); tone(660, 0.3, at + 0.27, 0.6); }
  else tone(1320, 0.08, at, 0.35);
  return perfTimeOf(c, at);
}

/** High ping for a top-zone hit, low buzz for a penalty (a no-shoot), plain tick otherwise. */
export function hitSound(score: number | null, best = 10): void {
  const c = audio();
  const at = c.currentTime + 0.005;
  if (score !== null && score < 0) { tone(220, 0.18, at, 0.35, 'sawtooth'); return; }
  tone(score && score >= best * 0.9 ? 2400 : 1900, 0.045, at, 0.35, 'triangle');
}
