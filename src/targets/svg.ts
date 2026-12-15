/** SVG artwork for the targets: the printable page and the flat face used in the live view. */
import { AR } from '../vendor/aruco.js';
import { MARKER_DICTIONARY, type MarkerDef, type TargetDef } from './index';

let dict: { codeList: string[]; markSize: number } | null = null;
const f = (n: number) => +n.toFixed(3);

export function markerSvg(m: MarkerDef): string {
  dict ??= new AR.Dictionary(MARKER_DICTIONARY);
  const cells = dict.markSize, bits = dict.codeList[m.id], c = m.size / cells, q = c; // quiet zone: one cell
  let s = `<g class="marker" data-id="${m.id}">`;
  s += `<rect x="${f(m.x - q)}" y="${f(m.y - q)}" width="${f(m.size + 2 * q)}" height="${f(m.size + 2 * q)}" fill="#fff"/>`;
  s += `<rect x="${f(m.x)}" y="${f(m.y)}" width="${f(m.size)}" height="${f(m.size)}" fill="#000"/>`;
  const n = cells - 2;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++)
    if (bits[y * n + x] === '1') s += `<rect x="${f(m.x + (x + 1) * c)}" y="${f(m.y + (y + 1) * c)}" width="${f(c + 0.01)}" height="${f(c + 0.01)}" fill="#fff"/>`;
  return s + '</g>';
}

/** The target face in page mm: the design's artwork, or rings, score numbers and the aim mark. */
export function faceSvg(t: TargetDef, opts: { ink?: string; numbers?: boolean; light?: boolean } = {}): string {
  if (t.art) return t.art;
  const ink = opts.ink ?? '#1a1a1a';
  const { x: cx, y: cy } = t.aim;
  let s = '';
  const rings = t.rings ?? [];
  // Alternate faint bands help the eye; kept very light so the paper stays bright for the laser.
  for (let i = rings.length - 1; i >= 0; i--)
    s += `<circle cx="${cx}" cy="${cy}" r="${rings[i].r}" fill="${i % 2 ? (opts.light ? '#f4f4f4' : '#f6f6f6') : '#fff'}" stroke="${ink}" stroke-width="${i === 0 ? 0.9 : 0.5}"/>`;
  if (opts.numbers !== false) {
    const fs = Math.min(4.2, (rings[1]?.r ?? 10) - rings[0].r) * 0.85;
    for (let i = 1; i < rings.length; i++) {
      const r = (rings[i].r + rings[i - 1].r) / 2;
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]])
        s += `<text x="${f(cx + dx * r)}" y="${f(cy + dy * r)}" font-size="${f(fs)}" fill="#777" text-anchor="middle" dominant-baseline="central" font-family="Helvetica, Arial, sans-serif">${rings[i].score}</text>`;
    }
  }
  if (opts.numbers !== false) s += `<text x="${cx}" y="${f(cy - rings[0].r * 0.6)}" font-size="${f(Math.min(4.2, rings[0].r * 0.3))}" fill="#777" text-anchor="middle" dominant-baseline="central" font-family="Helvetica, Arial, sans-serif">${rings[0].score}</text>`;
  s += `<path d="M${cx - 4} ${cy}H${cx - 1.2}M${cx + 1.2} ${cy}H${cx + 4}M${cx} ${cy - 4}V${cy - 1.2}M${cx} ${cy + 1.2}V${cy + 4}" stroke="${ink}" stroke-width="0.35"/>`;
  s += `<circle cx="${cx}" cy="${cy}" r="0.6" fill="${ink}"/>`;
  return s;
}

/** The complete printable page. Width and height are in mm so it prints at true size. */
export function printableSvg(t: TargetDef): string {
  const { width: W, height: H, name: paper } = t.paper;
  const font = 'font-family="Helvetica, Arial, sans-serif"';
  const top = Math.min(...t.markers.map((m) => m.y));
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">`;
  s += `<title>DotDrill target: ${t.name}</title>`;
  s += `<rect width="${W}" height="${H}" fill="#fff"/>`;
  s += faceSvg(t);
  for (const m of t.markers) s += markerSvg(m);
  s += `<text x="${W / 2}" y="${top + 10}" font-size="7" font-weight="700" text-anchor="middle" fill="#111" ${font}>DotDrill</text>`;
  s += `<text x="${W / 2}" y="${top + 17}" font-size="3.6" text-anchor="middle" fill="#444" ${font}>${t.name} · laser dry-fire target · ${paper}</text>`;
  s += `<text x="${W / 2}" y="${top + 22.5}" font-size="3.2" text-anchor="middle" fill="#444" ${font}>Print at 100% / Actual size, no scaling. Keep all four corner squares visible to the camera.</text>`;
  // 100 mm check bar.
  const b = t.checkBar;
  s += `<text x="${b.x + b.length / 2}" y="${b.y - 3.5}" font-size="3" text-anchor="middle" fill="#333" ${font}>This bar must measure ${b.length} mm. If it does not, reprint at 100%.</text>`;
  s += `<path d="M${b.x} ${b.y}H${b.x + b.length}" stroke="#000" stroke-width="0.4"/>`;
  for (let i = 0; i <= b.length; i += 10) s += `<path d="M${b.x + i} ${b.y - (i % 50 === 0 ? 2.5 : 1.5)}V${b.y + (i % 50 === 0 ? 2.5 : 1.5)}" stroke="#000" stroke-width="0.3"/>`;
  s += `<text x="${b.x}" y="${b.y + 6}" font-size="2.6" text-anchor="middle" fill="#333" ${font}>0</text>`;
  s += `<text x="${b.x + b.length}" y="${b.y + 6}" font-size="2.6" text-anchor="middle" fill="#333" ${font}>${b.length} mm</text>`;
  s += `<text x="${W / 2}" y="${b.y + 9.5}" font-size="2.6" text-anchor="middle" fill="#a00" ${font}>Dry fire only. Unload, keep live ammunition out of the room and use a safe backstop.</text>`;
  return s + '</svg>';
}
