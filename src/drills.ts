/**
 * Drill rules, independent of the DOM. Times are performance.now() milliseconds. The UI feeds it the
 * clock (tick) and the shots; it says when to beep and when the drill is over.
 */
import { nearestAim, type Pt, type TargetDef } from './targets';
import { scoreHit, maxScore } from './scoring';
import { groupStats } from './stats';
import type { DrillKind, SessionRecord, ShotRecord } from './storage';

export interface DrillParams { parS: number; drawMinS: number; drawMaxS: number; timingOffsetMs: number; poiX: number; poiY: number }

export type Phase = 'standby' | 'live' | 'done';

export interface DrillShot extends ShotRecord { at: number; rawX: number; rawY: number }

export interface Beep { kind: 'start' | 'end'; at: number }

export const STANDBY_PAR_MS = 2000;
/** After the end beep, shots fired up to the beep can still arrive (processing delay). */
const LATE_GRACE_MS = 350;

export class Drill {
  phase: Phase = 'standby';
  readonly shots: DrillShot[] = [];
  startAt = 0;
  /** Start beep: when the shooter may fire (draw, par). */
  goAt: number | null = null;
  /** End beep (par). */
  endAt: number | null = null;
  result = '';
  private stoppedAt: number | null = null;

  constructor(readonly kind: DrillKind, readonly target: TargetDef, readonly p: DrillParams, private rand: () => number = Math.random) {}

  /** Starts the drill. Returns the beeps to schedule. */
  start(now: number): Beep[] {
    this.startAt = now;
    if (this.kind === 'draw') {
      const lo = Math.min(this.p.drawMinS, this.p.drawMaxS), hi = Math.max(this.p.drawMinS, this.p.drawMaxS);
      this.goAt = now + (lo + this.rand() * (hi - lo)) * 1000;
      return [{ kind: 'start', at: this.goAt }];
    }
    if (this.kind === 'par') {
      this.goAt = now + STANDBY_PAR_MS;
      this.endAt = this.goAt + this.p.parS * 1000;
      return [{ kind: 'start', at: this.goAt }, { kind: 'end', at: this.endAt }];
    }
    this.phase = 'live';
    return [];
  }

  /** The audio layer reports when a beep will actually sound; timing is measured from that. */
  setBeepTime(kind: 'start' | 'end', at: number): void {
    if (kind === 'start' && this.goAt !== null) {
      if (this.endAt !== null) this.endAt += at - this.goAt;
      this.goAt = at;
    } else if (kind === 'end' && this.endAt !== null) this.endAt = at;
  }

  tick(now: number): void {
    if (this.phase === 'done') return;
    if (this.phase === 'standby' && this.goAt !== null && now >= this.goAt) this.phase = 'live';
    if (this.kind === 'par' && this.endAt !== null && now >= this.endAt + LATE_GRACE_MS) this.finish(now, `${this.counted().length} hit${this.counted().length === 1 ? '' : 's'} in ${this.p.parS} s`);
  }

  /** Shot time corrected for the beep-to-camera delay. */
  private corrected(at: number): number { return at - this.p.timingOffsetMs; }

  addShot(at: number, raw: Pt): DrillShot | null {
    if (this.phase === 'done') return null;
    const page = { x: raw.x + this.p.poiX, y: raw.y + this.p.poiY };
    const t = this.corrected(at);
    let flag: DrillShot['flag'];
    if (this.goAt !== null && t < this.goAt) flag = 'early';
    if (this.endAt !== null && t > this.endAt) flag = 'late';
    const counted = this.counted();
    const prev = counted[counted.length - 1];
    let split: number | null = null;
    if (!flag) split = prev ? t - prev.at : this.goAt !== null ? t - this.goAt : null;
    const shot: DrillShot = {
      n: this.shots.length + 1, t: at - this.startAt, at: t, x: page.x, y: page.y, rawX: raw.x, rawY: raw.y,
      score: flag ? 0 : scoreHit(this.target, page), split, flag,
    };
    this.shots.push(shot);
    if (this.kind === 'draw') this.finish(at, flag === 'early' ? 'Early: shot before the beep' : `Draw ${(split! / 1000).toFixed(2)} s`);
    else if ((this.kind === 'five' || this.kind === 'zero') && counted.length + 1 >= 5) this.finish(at, '');
    return shot;
  }

  finish(now: number, result = ''): void {
    if (this.phase === 'done') return;
    this.phase = 'done';
    this.stoppedAt = now;
    if (result) this.result = result;
  }

  counted(): DrillShot[] { return this.shots.filter((s) => !s.flag); }

  totalScore(): number { return this.counted().reduce((s, x) => s + x.score, 0); }

  stats() { return groupStats(this.counted(), this.target.aims); }

  /** For zeroing: the correction that would move this group's centre onto the aim point (page mm). */
  zeroCorrection(): Pt | null {
    const c = this.counted();
    if (!c.length) return null;
    let dx = 0, dy = 0;
    for (const s of c) { const a = nearestAim(this.target, { x: s.rawX, y: s.rawY }); dx += a.x - s.rawX; dy += a.y - s.rawY; }
    return { x: dx / c.length, y: dy / c.length };
  }

  toRecord(id: string, startedAtEpoch: number, laser: string): SessionRecord {
    const counted = this.counted();
    const first = counted[0];
    return {
      id, v: 1, kind: this.kind, targetId: this.target.id, laser, startedAt: startedAtEpoch,
      durationMs: (this.stoppedAt ?? this.startAt) - this.startAt,
      params: { parS: this.kind === 'par' ? this.p.parS : undefined, drawDelayMs: this.goAt !== null ? this.goAt - this.startAt : undefined },
      calibration: { timingOffsetMs: this.p.timingOffsetMs, poiX: this.p.poiX, poiY: this.p.poiY },
      shots: this.shots.map(({ n, t, x, y, score, split, flag }) => ({ n, t, x, y, score, split, flag })),
      totalScore: this.totalScore(),
      maxScore: counted.length * maxScore(this.target),
      stats: this.stats(),
      drawTimeMs: this.kind === 'draw' ? (first?.split ?? null) : undefined,
      result: this.result || undefined,
    };
  }
}
