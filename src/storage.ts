/** Sessions and their shots, kept on the device in IndexedDB. */
import type { GroupStats } from './stats';

export type DrillKind = 'free' | 'five' | 'draw' | 'par' | 'zero';

export interface ShotRecord {
  n: number;
  /** ms from the session start. */
  t: number;
  /** Page mm, after the point-of-impact correction. */
  x: number;
  y: number;
  score: number;
  /** ms: from the beep for the first shot of a timed drill, else from the previous shot. */
  split: number | null;
  flag?: 'early' | 'late';
}

export interface SessionRecord {
  id: string;
  v: 1;
  kind: DrillKind;
  targetId: string;
  laser: string;
  /** Epoch ms. */
  startedAt: number;
  durationMs: number;
  params: { parS?: number; drawDelayMs?: number };
  calibration: { timingOffsetMs: number; poiX: number; poiY: number };
  shots: ShotRecord[];
  /** Counted shots only (not early or late). */
  totalScore: number;
  maxScore: number;
  stats: GroupStats;
  /** Draw: beep to shot, ms. */
  drawTimeMs?: number | null;
  result?: string;
}

const DB = 'dotdrill', STORE = 'sessions';
let dbp: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const s = req.result.createObjectStore(STORE, { keyPath: 'id' });
      s.createIndex('startedAt', 'startedAt');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(r ? r.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function saveSession(s: SessionRecord): Promise<void> { await tx('readwrite', (st) => st.put(s)); }
export async function getSession(id: string): Promise<SessionRecord | undefined> { return tx<SessionRecord>('readonly', (st) => st.get(id)); }
export async function deleteSession(id: string): Promise<void> { await tx('readwrite', (st) => st.delete(id)); }
export async function clearSessions(): Promise<void> { await tx('readwrite', (st) => st.clear()); }
export async function listSessions(): Promise<SessionRecord[]> {
  const all = (await tx<SessionRecord[]>('readonly', (st) => st.getAll())) ?? [];
  return all.sort((a, b) => b.startedAt - a.startedAt);
}

export function newId(): string {
  return (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
}

const DRILL_NAMES: Record<DrillKind, string> = { free: 'Free practice', five: 'Five-shot group', draw: 'Draw', par: 'Par time', zero: 'Laser zeroing' };
export const drillName = (k: DrillKind) => DRILL_NAMES[k] ?? k;

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(sessions: SessionRecord[]): string {
  const rows = [['session_id', 'started_at', 'drill', 'target', 'shot', 't_ms', 'x_mm', 'y_mm', 'score', 'split_ms', 'flag']];
  for (const s of [...sessions].sort((a, b) => a.startedAt - b.startedAt))
    for (const sh of s.shots)
      rows.push([s.id, new Date(s.startedAt).toISOString(), s.kind, s.targetId, String(sh.n), sh.t.toFixed(0), sh.x.toFixed(2), sh.y.toFixed(2), String(sh.score), sh.split === null ? '' : sh.split.toFixed(0), sh.flag ?? '']);
  return rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}

export function toJson(sessions: SessionRecord[]): string {
  return JSON.stringify({ app: 'dotdrill', format: 1, exportedAt: new Date().toISOString(), sessions }, null, 1);
}

/** Validates and stores sessions from an export file. Existing sessions with the same id are replaced. */
export async function importJson(text: string): Promise<number> {
  const data = JSON.parse(text) as { app?: string; sessions?: unknown };
  const list = Array.isArray(data) ? data : data.sessions;
  if (!Array.isArray(list)) throw new Error('No sessions found in this file.');
  let n = 0;
  for (const raw of list as SessionRecord[]) {
    if (!raw || typeof raw.id !== 'string' || typeof raw.startedAt !== 'number' || !Array.isArray(raw.shots)) continue;
    if (!raw.shots.every((s) => typeof s.x === 'number' && typeof s.y === 'number' && typeof s.score === 'number')) continue;
    await saveSession({ ...raw, v: 1 });
    n++;
  }
  if (!n) throw new Error('No valid sessions found in this file.');
  return n;
}
