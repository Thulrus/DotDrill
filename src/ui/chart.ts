/** Minimal SVG line chart for the history trend. */
export interface ChartPoint { x: number; y: number; label: string }

export function lineChart(points: ChartPoint[], opts: { yLabel: string; lowerIsBetter?: boolean; fmt?: (v: number) => string }): string {
  const W = 360, H = 190, L = 38, R = 10, T = 10, B = 24;
  const fmt = opts.fmt ?? ((v: number) => v.toFixed(1));
  if (points.length === 0) return `<svg viewBox="0 0 ${W} ${H}" class="chart"><text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="currentColor" opacity=".6">No data yet</text></svg>`;
  const ys = points.map((p) => p.y);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.1; lo -= pad; hi += pad;
  const n = points.length;
  const X = (i: number) => L + (n === 1 ? (W - L - R) / 2 : (i / (n - 1)) * (W - L - R));
  const Y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${opts.yLabel} by session">`;
  for (let k = 0; k <= 4; k++) {
    const v = lo + ((hi - lo) * k) / 4, y = Y(v);
    s += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="currentColor" opacity=".12"/>`;
    s += `<text x="${L - 6}" y="${y}" font-size="11" text-anchor="end" dominant-baseline="central" fill="currentColor" opacity=".7">${fmt(v)}</text>`;
  }
  s += `<text x="${L}" y="${H - 6}" font-size="11" fill="currentColor" opacity=".7">${points[0].label}</text>`;
  if (n > 1) s += `<text x="${W - R}" y="${H - 6}" font-size="11" text-anchor="end" fill="currentColor" opacity=".7">${points[n - 1].label}</text>`;
  s += `<polyline fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" points="${points.map((p, i) => `${X(i)},${Y(p.y)}`).join(' ')}"/>`;
  // 5-session moving average.
  if (n >= 5) {
    const avg = points.map((_, i) => { const w = points.slice(Math.max(0, i - 4), i + 1); return w.reduce((a, b) => a + b.y, 0) / w.length; });
    s += `<polyline fill="none" stroke="currentColor" stroke-dasharray="4 4" opacity=".55" stroke-width="1.5" points="${avg.map((v, i) => `${X(i)},${Y(v)}`).join(' ')}"/>`;
  }
  points.forEach((p, i) => { s += `<circle cx="${X(i)}" cy="${Y(p.y)}" r="3" fill="var(--accent)"><title>${p.label}: ${fmt(p.y)}</title></circle>`; });
  return s + '</svg>';
}
