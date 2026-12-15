/** Flat drawing of a target with numbered hits. */
import { svg } from './dom';
import { faceSvg } from '../targets/svg';
import { zoneBounds, type Pt, type TargetDef } from '../targets';

export interface FaceShot { x: number; y: number; n: number; flag?: string }

export function targetFace(t: TargetDef, shots: FaceShot[], opts: { mpi?: Pt | null; highlightLast?: boolean; crop?: boolean } = {}): SVGSVGElement {
  const b = zoneBounds(t);
  const outer = Math.max(b.x1 - b.x0, b.y1 - b.y0) / 2, mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2;
  let x0 = mx - outer * 1.12, y0 = my - outer * 1.12, size = outer * 2.24, w = size, hgt = size;
  const outside = shots.some((s) => Math.abs(s.x - mx) > outer * 1.08 || Math.abs(s.y - my) > outer * 1.08);
  if (opts.crop === false || outside) { x0 = 0; y0 = 0; w = t.paper.width; hgt = t.paper.height; }
  const r = Math.max(3, Math.min(outer, 75) * 0.055), fs = r * 1.1;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${w} ${hgt}" class="face">`;
  if (w === t.paper.width) {
    s += `<rect width="${t.paper.width}" height="${t.paper.height}" fill="#fff"/>`;
    for (const m of t.markers) s += `<rect x="${m.x}" y="${m.y}" width="${m.size}" height="${m.size}" fill="#ddd"/>`;
  }
  s += faceSvg(t, { light: true });
  shots.forEach((p, i) => {
    const last = opts.highlightLast !== false && i === shots.length - 1;
    const flagged = Boolean(p.flag);
    if (last) s += `<circle cx="${p.x}" cy="${p.y}" r="${r * 1.9}" fill="none" stroke="#ff9900" stroke-width="${r * 0.35}" opacity=".9"/>`;
    s += `<circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${flagged ? '#fff' : last ? '#ff6a00' : '#d0142c'}" fill-opacity="${flagged ? 1 : 0.88}" stroke="${flagged ? '#999' : '#fff'}" stroke-width="${r * 0.18}"/>`;
    s += `<text x="${p.x}" y="${p.y}" font-size="${fs}" fill="${flagged ? '#777' : '#fff'}" font-weight="700" text-anchor="middle" dominant-baseline="central" font-family="system-ui, sans-serif">${p.n}</text>`;
  });
  if (opts.mpi) {
    const { x, y } = opts.mpi, k = r * 1.4;
    s += `<path d="M${x - k} ${y}H${x + k}M${x} ${y - k}V${y + k}" stroke="#0a6cff" stroke-width="${r * 0.3}"/>`;
  }
  return svg(s + '</svg>');
}
