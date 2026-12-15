import { h, svg, download, toast, fmtSec, fmtMm, segmented } from '../ui/dom';
import { listSessions, getSession, deleteSession, clearSessions, toCsv, toJson, importJson, drillName, type SessionRecord } from '../storage';
import { lineChart, type ChartPoint } from '../ui/chart';
import { targetFace } from '../ui/targetFace';
import { getTarget, nearestAim, targetLabel } from '../targets';
import { describeOffset } from '../stats';

type Metric = 'avg' | 'radius' | 'draw';

function metricPoints(sessions: SessionRecord[], m: Metric): ChartPoint[] {
  const chron = [...sessions].sort((a, b) => a.startedAt - b.startedAt);
  const label = (s: SessionRecord) => new Date(s.startedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  if (m === 'draw') return chron.filter((s) => s.kind === 'draw' && s.drawTimeMs).map((s) => ({ x: s.startedAt, y: s.drawTimeMs! / 1000, label: label(s) }));
  if (m === 'radius') return chron.filter((s) => s.stats.meanRadius !== null && s.stats.n >= 3).map((s) => ({ x: s.startedAt, y: s.stats.meanRadius!, label: label(s) }));
  return chron.filter((s) => s.stats.n > 0).map((s) => ({ x: s.startedAt, y: s.totalScore / s.stats.n, label: label(s) }));
}

export function historyPage(root: HTMLElement): void {
  const list = h('div', { class: 'list' });
  const chartBox = h('div', { class: 'chart-box' });
  let sessions: SessionRecord[] = [];
  let metric: Metric = 'avg';
  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });

  const renderChart = () => {
    const opts = metric === 'avg' ? { yLabel: 'Average score per shot', fmt: (v: number) => v.toFixed(1) } :
      metric === 'radius' ? { yLabel: 'Mean radius (mm)', lowerIsBetter: true } : { yLabel: 'Draw time (s)', lowerIsBetter: true, fmt: (v: number) => v.toFixed(2) };
    chartBox.innerHTML = lineChart(metricPoints(sessions, metric), opts);
  };

  const render = async () => {
    sessions = await listSessions();
    renderChart();
    list.replaceChildren(...(sessions.length ? sessions.map((s) => h('a', { class: 'list-item', href: `#/session/${s.id}` },
      h('div', null, h('strong', null, drillName(s.kind)), h('div', { class: 'muted small' }, new Date(s.startedAt).toLocaleString())),
      h('div', { class: 'right' }, h('strong', null, `${s.totalScore}/${s.maxScore}`), h('div', { class: 'muted small' },
        s.kind === 'draw' ? fmtSec(s.drawTimeMs) : `${s.stats.n} shot${s.stats.n === 1 ? '' : 's'}${s.stats.extremeSpread ? ` · ES ${fmtMm(s.stats.extremeSpread, 0)}` : ''}`)))) :
      [h('p', { class: 'muted' }, 'No sessions yet. Finished drills are saved here, on this device only.')]));
  };

  fileInput.addEventListener('change', async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    try { toast(`Imported ${await importJson(await f.text())} sessions.`); await render(); } catch (e) { toast(`Import failed: ${(e as Error).message}`); }
    fileInput.value = '';
  });

  const stamp = () => new Date().toISOString().slice(0, 10);
  root.append(
    h('header', { class: 'page-head' }, h('a', { href: '#/', class: 'back' }, '‹ Home'), h('h1', null, 'History')),
    h('section', { class: 'card' }, h('h2', null, 'Trend'),
      segmented([['avg', 'Score/shot'], ['radius', 'Group size'], ['draw', 'Draw time']], metric, (v) => { metric = v; renderChart(); }), chartBox),
    list,
    h('section', { class: 'card' }, h('h2', null, 'Your data'),
      h('p', { class: 'muted small' }, 'Sessions stay in this browser on this device. Export them to keep a backup or move them to another device.'),
      h('div', { class: 'row gap wrap' },
        h('button', { class: 'btn', onclick: async () => download(`dotdrill-shots-${stamp()}.csv`, toCsv(await listSessions()), 'text/csv') }, 'Export CSV'),
        h('button', { class: 'btn', onclick: async () => download(`dotdrill-${stamp()}.json`, toJson(await listSessions()), 'application/json') }, 'Export JSON'),
        h('button', { class: 'btn', onclick: () => fileInput.click() }, 'Import JSON'), fileInput,
        h('button', { class: 'btn danger', onclick: async () => { if (confirm('Delete every saved session on this device? This cannot be undone.')) { await clearSessions(); await render(); } } }, 'Delete all'))),
  );
  void render();
}

export async function sessionPage(root: HTMLElement, id: string): Promise<void> {
  const s = await getSession(id);
  root.append(h('header', { class: 'page-head' }, h('a', { href: '#/history', class: 'back' }, '‹ History'), h('h1', null, s ? drillName(s.kind) : 'Session')));
  if (!s) { root.append(h('p', null, 'This session no longer exists.')); return; }
  const t = getTarget(s.targetId);
  root.append(
    h('p', { class: 'muted' }, `${new Date(s.startedAt).toLocaleString()} · ${targetLabel(t)} · ${s.laser} laser${s.result ? ` · ${s.result}` : ''}`),
    targetFace(t, s.shots, { mpi: s.stats.mpi, highlightLast: false }),
    h('dl', { class: 'kv' },
      h('dt', null, 'Score'), h('dd', null, `${s.totalScore} / ${s.maxScore}`),
      h('dt', null, 'Shots'), h('dd', null, String(s.stats.n)),
      s.kind === 'draw' ? [h('dt', null, 'Time to first shot'), h('dd', null, fmtSec(s.drawTimeMs))] : null,
      s.kind === 'par' ? [h('dt', null, 'Par time'), h('dd', null, `${s.params.parS} s`)] : null,
      h('dt', null, 'Mean point of impact'), h('dd', null, describeOffset(s.stats.offset)),
      h('dt', null, 'Extreme spread'), h('dd', null, fmtMm(s.stats.extremeSpread)),
      h('dt', null, 'Mean radius'), h('dd', null, fmtMm(s.stats.meanRadius))),
    h('table', { class: 'shots' },
      h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'Time'), h('th', null, 'Split'), h('th', null, 'Score'), h('th', null, 'x, y (mm)'))),
      h('tbody', null, ...s.shots.map((sh) => h('tr', { class: sh.flag ? 'flagged' : '' },
        h('td', null, String(sh.n)), h('td', null, fmtSec(sh.t)), h('td', null, sh.flag ?? fmtSec(sh.split)), h('td', null, String(sh.score)),
        (() => { const a = nearestAim(t, sh); return h('td', null, `${(sh.x - a.x).toFixed(1)}, ${(a.y - sh.y).toFixed(1)}`); })())))),
    h('p', { class: 'muted small' }, t.aims.length > 1 ? 'x, y are measured from the nearest aim point: + is right and up.' : 'x, y are measured from the aim point: + is right and up.'),
    h('div', { class: 'row gap' }, h('button', { class: 'btn danger', onclick: async () => {
      if (confirm('Delete this session?')) { await deleteSession(s.id); location.hash = '#/history'; }
    } }, 'Delete session')),
  );
  void svg;
}
