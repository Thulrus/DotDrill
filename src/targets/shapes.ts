/** Scoring shapes in page mm (y down): hit tests, bounds and SVG. */
export type Shape =
  | { kind: 'circle'; cx: number; cy: number; r: number }
  /** rot: degrees clockwise. */
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number; rot?: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; rx?: number }
  | { kind: 'poly'; pts: [number, number][] }
  /** Ring segment: radii r0..r1, angles a0..a1 in degrees clockwise from straight up (a dartboard wedge). */
  | { kind: 'sector'; cx: number; cy: number; r0: number; r1: number; a0: number; a1: number };

export interface Pt { x: number; y: number }

const f = (n: number) => +n.toFixed(3);

/** Edge counts as inside. */
export function contains(s: Shape, p: Pt): boolean {
  switch (s.kind) {
    case 'circle': return Math.hypot(p.x - s.cx, p.y - s.cy) <= s.r;
    case 'ellipse': {
      const a = -((s.rot ?? 0) * Math.PI) / 180, dx = p.x - s.cx, dy = p.y - s.cy;
      const u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a);
      return (u / s.rx) ** 2 + (v / s.ry) ** 2 <= 1;
    }
    case 'rect': return p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h;
    case 'poly': {
      let inside = false;
      const q = s.pts;
      for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
        const [xi, yi] = q[i], [xj, yj] = q[j];
        if ((yi > p.y) !== (yj > p.y) && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }
    case 'sector': {
      const dx = p.x - s.cx, dy = p.y - s.cy, r = Math.hypot(dx, dy);
      if (r < s.r0 || r > s.r1) return false;
      const ang = (Math.atan2(dx, -dy) * 180) / Math.PI; // 0 = up, clockwise
      const rel = (((ang - s.a0) % 360) + 360) % 360;
      return rel <= s.a1 - s.a0;
    }
  }
}

export function bounds(s: Shape): { x0: number; y0: number; x1: number; y1: number } {
  switch (s.kind) {
    case 'circle': return { x0: s.cx - s.r, y0: s.cy - s.r, x1: s.cx + s.r, y1: s.cy + s.r };
    case 'ellipse': { const m = Math.max(s.rx, s.ry); return { x0: s.cx - m, y0: s.cy - m, x1: s.cx + m, y1: s.cy + m }; }
    case 'rect': return { x0: s.x, y0: s.y, x1: s.x + s.w, y1: s.y + s.h };
    case 'poly': {
      const xs = s.pts.map((p) => p[0]), ys = s.pts.map((p) => p[1]);
      return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    }
    case 'sector': return { x0: s.cx - s.r1, y0: s.cy - s.r1, x1: s.cx + s.r1, y1: s.cy + s.r1 };
  }
}

function polar(cx: number, cy: number, r: number, a: number): string {
  const t = (a * Math.PI) / 180;
  return `${f(cx + r * Math.sin(t))} ${f(cy - r * Math.cos(t))}`;
}

/** The shape as an SVG element; attrs is raw attribute text (fill, stroke…). */
export function shapeSvg(s: Shape, attrs: string): string {
  switch (s.kind) {
    case 'circle': return `<circle cx="${f(s.cx)}" cy="${f(s.cy)}" r="${f(s.r)}" ${attrs}/>`;
    case 'ellipse': return `<ellipse cx="${f(s.cx)}" cy="${f(s.cy)}" rx="${f(s.rx)}" ry="${f(s.ry)}"${s.rot ? ` transform="rotate(${s.rot} ${f(s.cx)} ${f(s.cy)})"` : ''} ${attrs}/>`;
    case 'rect': return `<rect x="${f(s.x)}" y="${f(s.y)}" width="${f(s.w)}" height="${f(s.h)}"${s.rx ? ` rx="${s.rx}"` : ''} ${attrs}/>`;
    case 'poly': return `<polygon points="${s.pts.map(([x, y]) => `${f(x)},${f(y)}`).join(' ')}" ${attrs}/>`;
    case 'sector': {
      const large = s.a1 - s.a0 > 180 ? 1 : 0;
      let d = `M${polar(s.cx, s.cy, s.r1, s.a0)}A${f(s.r1)} ${f(s.r1)} 0 ${large} 1 ${polar(s.cx, s.cy, s.r1, s.a1)}`;
      d += s.r0 > 0 ? `L${polar(s.cx, s.cy, s.r0, s.a1)}A${f(s.r0)} ${f(s.r0)} 0 ${large} 0 ${polar(s.cx, s.cy, s.r0, s.a0)}Z` : `L${f(s.cx)} ${f(s.cy)}Z`;
      return `<path d="${d}" ${attrs}/>`;
    }
  }
}
