/**
 * The fun targets. Each design is drawn around the page centre in a 188 x 188 mm box (±94 mm), which clears
 * the corner markers, the header and the check bar on both Letter and A4.
 *
 * Fills stay pale: dark ink swallows a red dot, and the camera has to see it. Zones are listed in priority
 * order (first match scores), artwork is drawn back to front.
 *
 * Only ever append to FUN_DESIGNS: a design's position fixes its marker IDs (see index.ts).
 */
import { shapeSvg, type Pt, type Shape } from './shapes';

interface Zone { shape: Shape; score: number }
export interface FunDesign {
  key: string;
  name: string;
  description: string;
  build(cx: number, cy: number): { zones: Zone[]; aims: Pt[]; art: string };
}

const INK = '#1a1a1a';
const FONT = 'font-family="Helvetica, Arial, sans-serif"';
const PASTEL = { pink: '#ffd6dc', peach: '#ffe1c2', yellow: '#fff1a8', mint: '#d2f2da', sky: '#d4e9ff', lilac: '#e6dcff', steel: '#e9ebee', khaki: '#efe8d6' };
const f = (n: number) => +n.toFixed(3);

/** Collects zones, aims and artwork in coordinates relative to the page centre. */
class B {
  zones: Zone[] = [];
  aims: Pt[] = [];
  art = '';
  constructor(readonly cx: number, readonly cy: number) {}
  circle(x: number, y: number, r: number): Shape { return { kind: 'circle', cx: this.cx + x, cy: this.cy + y, r }; }
  ellipse(x: number, y: number, rx: number, ry: number, rot = 0): Shape { return { kind: 'ellipse', cx: this.cx + x, cy: this.cy + y, rx, ry, rot }; }
  rect(x: number, y: number, w: number, h: number, rx?: number): Shape { return { kind: 'rect', x: this.cx + x, y: this.cy + y, w, h, rx }; }
  poly(pts: [number, number][]): Shape { return { kind: 'poly', pts: pts.map(([x, y]) => [this.cx + x, this.cy + y]) }; }
  sector(r0: number, r1: number, a0: number, a1: number): Shape { return { kind: 'sector', cx: this.cx, cy: this.cy, r0, r1, a0, a1 }; }
  zone(shape: Shape, score: number) { this.zones.push({ shape, score }); return this; }
  aim(x: number, y: number) { this.aims.push({ x: this.cx + x, y: this.cy + y }); return this; }
  draw(shape: Shape, fill: string, stroke = INK, width = 0.6, extra = '') {
    this.art += shapeSvg(shape, `fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"${extra ? ' ' + extra : ''}`);
    return this;
  }
  /** Dashed outline of an inner scoring zone. */
  dashed(shape: Shape) { return this.draw(shape, 'none', '#777', 0.4, 'stroke-dasharray="2 1.4"'); }
  text(x: number, y: number, s: string, size = 4, fill = '#777', extra = '') {
    this.art += `<text x="${f(this.cx + x)}" y="${f(this.cy + y)}" font-size="${size}" fill="${fill}" text-anchor="middle" dominant-baseline="central" ${FONT}${extra ? ' ' + extra : ''}>${s}</text>`;
    return this;
  }
  path(d: (x: number, y: number) => string, attrs: string) {
    this.art += `<path d="${d(this.cx, this.cy)}" ${attrs}/>`;
    return this;
  }
  cross(x: number, y: number, k = 2.5) {
    const X = this.cx + x, Y = this.cy + y;
    this.art += `<path d="M${f(X - k)} ${f(Y)}H${f(X + k)}M${f(X)} ${f(Y - k)}V${f(Y + k)}" stroke="${INK}" stroke-width="0.3"/>`;
    return this;
  }
  done() { return { zones: this.zones, aims: this.aims, art: this.art }; }
}

/** Points of a human outline at scale s, offset (ox, oy), with the torso cut off at y = bottom. */
function figure(ox: number, oy: number, s: number, bottom: number) {
  const P = (x: number, y: number): [number, number] => [ox + x * s, oy + y * s];
  const torso: [number, number][] = [P(-24, -42), P(24, -42), P(62, -28), P(72, -12), [ox + 76 * s, bottom], [ox - 76 * s, bottom], P(-72, -12), P(-62, -28)];
  const inner: [number, number][] = [P(-20, -36), P(20, -36), P(50, -24), P(56, -8), P(56, 70), P(-56, 70), P(-56, -8), P(-50, -24)];
  return {
    head: { x: ox, y: oy - 68 * s, rx: 19 * s, ry: 24 * s },
    headBox: { x: ox - 10 * s, y: oy - 77 * s, w: 20 * s, h: 15 * s },
    neck: { x: ox - 9 * s, y: oy - 50 * s, w: 18 * s, h: 10 * s },
    chest: { x: ox - 26 * s, y: oy - 26 * s, w: 52 * s, h: 62 * s },
    torso, inner,
  };
}

function drawFigure(b: B, g: ReturnType<typeof figure>, fill: string) {
  b.draw(b.rect(g.neck.x, g.neck.y, g.neck.w, g.neck.h), fill);
  b.draw(b.poly(g.torso), fill);
  b.draw(b.ellipse(g.head.x, g.head.y, g.head.rx, g.head.ry), fill);
}

/** A threat figure scoring 5 (head box, chest), 3 (head, inner body) and 1 (the rest). */
function scoredFigure(b: B, g: ReturnType<typeof figure>, s: number) {
  b.zone(b.rect(g.headBox.x, g.headBox.y, g.headBox.w, g.headBox.h), 5)
    .zone(b.rect(g.chest.x, g.chest.y, g.chest.w, g.chest.h), 5)
    .zone(b.ellipse(g.head.x, g.head.y, g.head.rx, g.head.ry), 3)
    .zone(b.poly(g.inner), 3)
    .zone(b.rect(g.neck.x, g.neck.y, g.neck.w, g.neck.h), 1)
    .zone(b.poly(g.torso), 1);
  b.aim(g.chest.x + g.chest.w / 2, g.chest.y + g.chest.h / 2).aim(g.head.x, g.head.y);
  drawFigure(b, g, PASTEL.khaki);
  b.dashed(b.poly(g.inner)).dashed(b.rect(g.chest.x, g.chest.y, g.chest.w, g.chest.h)).dashed(b.rect(g.headBox.x, g.headBox.y, g.headBox.w, g.headBox.h));
  const fs = 4.2 * Math.max(0.8, s);
  b.text(g.chest.x + g.chest.w - 3.5 * s, g.chest.y + 4 * s, '5', fs)
    .text(g.inner[3][0] - 4 * s, g.inner[3][1] + 6 * s, '3', fs)
    .text(g.torso[3][0] - 8 * s, g.torso[3][1] + 22 * s, '1', fs)
    .text(g.head.x + 13 * s, g.head.y - 11 * s, '3', fs);
}

/** Heart curve points (y down), the point upward: a spade's body. Width ±16, height about 29, times s. */
function spade(x: number, y: number, s: number, flip = false): [number, number][][] {
  const k = flip ? -1 : 1, pts: [number, number][] = [];
  for (let i = 0; i < 64; i++) {
    const t = (i / 64) * Math.PI * 2;
    const hx = 16 * Math.sin(t) ** 3, hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push([x + k * hx * s, y + k * (hy + 2) * s]);
  }
  const stem: [number, number][] = [[x, y + k * 6 * s], [x + k * 6 * s, y + k * 20 * s], [x - k * 6 * s, y + k * 20 * s]];
  return [pts, stem];
}

export const FUN_DESIGNS: FunDesign[] = [
  {
    key: 'nine-dots',
    name: 'Nine dots',
    description: 'Nine 1-inch dots. Every hit inside a dot scores 10. Work through them in order, or have a friend call them out.',
    build(cx, cy) {
      const b = new B(cx, cy);
      for (let i = 0; i < 9; i++) {
        const x = ((i % 3) - 1) * 62, y = (Math.floor(i / 3) - 1) * 62;
        b.zone(b.circle(x, y, 12.7), 10).aim(x, y);
        b.draw(b.circle(x, y, 12.7), '#fff', INK, 0.8).cross(x, y).text(x - 15, y - 15, String(i + 1), 6, '#444', 'font-weight="700"');
      }
      return b.done();
    },
  },
  {
    key: 'plate-rack',
    name: 'Plate rack',
    description: 'Two rows of steel plates. Big plates score 5, the small ones 10. Clear the rack left to right.',
    build(cx, cy) {
      const b = new B(cx, cy);
      const rows = [{ y: -38, r: 12.5, score: 5 }, { y: 42, r: 7.5, score: 10 }];
      for (const row of rows) for (let i = 0; i < 6; i++) b.zone(b.circle(-75 + i * 30, row.y, row.r), row.score).aim(-75 + i * 30, row.y);
      for (const row of rows) {
        const base = row.y + row.r + 16;
        b.draw(b.rect(-90, base + 6, 4, 14), PASTEL.steel).draw(b.rect(86, base + 6, 4, 14), PASTEL.steel);
        for (let i = 0; i < 6; i++) b.draw(b.rect(-75 + i * 30 - 2, row.y, 4, row.r + 16), PASTEL.steel);
        b.draw(b.rect(-94, base, 188, 6, 1), PASTEL.steel);
        for (let i = 0; i < 6; i++) b.draw(b.circle(-75 + i * 30, row.y, row.r), PASTEL.steel, INK, 0.8);
        b.text(0, base + 13, `${row.score} points each`, 4.2);
      }
      return b.done();
    },
  },
  {
    key: 'shrinking-dots',
    name: 'Shrinking dots',
    description: 'Five dots from 2 inches down to half an inch. The smaller the dot, the more it scores: 2, 4, 6, 8, 10.',
    build(cx, cy) {
      const b = new B(cx, cy);
      const dots = [[-60, 55, 25, 2], [-18, 22, 19, 4], [18, -5, 12.7, 6], [45, -30, 9.5, 8], [68, -52, 6.35, 10]];
      const fills = [PASTEL.sky, PASTEL.mint, PASTEL.yellow, PASTEL.peach, PASTEL.pink];
      for (const [x, y, r, sc] of [...dots].reverse()) b.zone(b.circle(x, y, r), sc).aim(x, y);
      dots.forEach(([x, y, r, sc], i) => {
        b.draw(b.circle(x, y, r), fills[i], INK, 0.8).cross(x, y, Math.min(2.5, r * 0.3));
        b.text(x - r * 0.75 - 5, y - r * 0.75 - 4, String(sc), 5.5, '#444', 'font-weight="700"');
      });
      return b.done();
    },
  },
  {
    key: 'silhouette',
    name: 'Silhouette',
    description: 'A plain figure. Head box and centre chest score 5, the dashed body and head 3, the edges 1.',
    build(cx, cy) {
      const b = new B(cx, cy);
      scoredFigure(b, figure(0, 0, 1, 92), 1);
      return b.done();
    },
  },
  {
    key: 'hostage',
    name: 'Hostage',
    description: 'A threat behind a hostage. Score the threat as usual (5, 3, 1), but a hit on the blue hostage costs 10 points.',
    build(cx, cy) {
      const b = new B(cx, cy);
      const threat = figure(22, 13.8, 0.85, 92), hostage = figure(-32, 34, 0.8, 92);
      b.zone(b.ellipse(hostage.head.x, hostage.head.y, hostage.head.rx, hostage.head.ry), -10)
        .zone(b.rect(hostage.neck.x, hostage.neck.y, hostage.neck.w, hostage.neck.h), -10)
        .zone(b.poly(hostage.torso), -10);
      scoredFigure(b, threat, 0.85);
      drawFigure(b, hostage, PASTEL.sky);
      b.text(-32, 62, 'NO SHOOT', 6, '#5b7db8', 'font-weight="700"').text(-32, 70, '−10', 5, '#5b7db8', 'font-weight="700"');
      return b.done();
    },
  },
  {
    key: 'darts',
    name: 'Darts',
    description: 'A dartboard: the number of the wedge, double on the outer band, triple on the inner one. Outer bull 25, bullseye 50.',
    build(cx, cy) {
      const b = new B(cx, cy);
      const order = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
      const k = 78 / 170, BULL = 6.35 * k, OUTER = 15.9 * k, T0 = 99 * k, T1 = 107 * k, D0 = 162 * k, D1 = 170 * k;
      b.zone(b.circle(0, 0, BULL), 50).zone(b.circle(0, 0, OUTER), 25).aim(0, 0);
      order.forEach((n, i) => {
        const a0 = i * 18 - 9, a1 = i * 18 + 9;
        b.zone(b.sector(T0, T1, a0, a1), n * 3).zone(b.sector(D0, D1, a0, a1), n * 2)
          .zone(b.sector(OUTER, T0, a0, a1), n).zone(b.sector(T1, D0, a0, a1), n);
      });
      order.forEach((n, i) => {
        const a0 = i * 18 - 9, a1 = i * 18 + 9, even = i % 2 === 0;
        b.draw(b.sector(OUTER, D0, a0, a1), even ? '#ffffff' : '#ececec', '#666', 0.3);
        b.draw(b.sector(T0, T1, a0, a1), even ? '#f6c3c3' : '#c7e9d0', '#666', 0.3);
        b.draw(b.sector(D0, D1, a0, a1), even ? '#f6c3c3' : '#c7e9d0', '#666', 0.3);
        const t = (i * 18 * Math.PI) / 180;
        b.text(85 * Math.sin(t), -85 * Math.cos(t), String(n), 6, '#333', 'font-weight="700"');
      });
      b.draw(b.circle(0, 0, OUTER), '#c7e9d0', '#666', 0.3).draw(b.circle(0, 0, BULL), '#f6c3c3', '#666', 0.3);
      return b.done();
    },
  },
  {
    key: 'balloons',
    name: 'Balloons',
    description: 'Pop the balloons. Big ones score 2, medium 5, the little ones 10.',
    build(cx, cy) {
      const b = new B(cx, cy);
      const size = { L: [17, 21, 2], M: [12, 15, 5], S: [7.5, 9.5, 10] } as const;
      const list: [number, number, keyof typeof size, string][] = [
        [-55, -55, 'L', PASTEL.pink], [50, -60, 'L', PASTEL.sky], [0, -15, 'L', PASTEL.yellow],
        [-5, -70, 'M', PASTEL.mint], [-62, -5, 'M', PASTEL.peach], [62, -12, 'M', PASTEL.lilac],
        [-30, 25, 'S', PASTEL.sky], [32, 22, 'S', PASTEL.pink], [26, -42, 'S', PASTEL.peach], [-28, -30, 'S', PASTEL.lilac],
      ];
      const byScore = [...list].sort((p, q) => size[q[2]][2] - size[p[2]][2]);
      for (const [x, y, s] of byScore) b.zone(b.ellipse(x, y, size[s][0], size[s][1]), size[s][2]).aim(x, y);
      const knot = [0, 80];
      for (const [x, y, s] of list) b.path((X, Y) => `M${f(X + x)} ${f(Y + y + size[s][1] + 2)}L${f(X + knot[0])} ${f(Y + knot[1])}`, `stroke="#888" stroke-width="0.35" fill="none"`);
      b.draw(b.poly([[0, 80], [-6, 88], [6, 88]]), PASTEL.pink, INK, 0.5);
      for (const [x, y, s, fill] of list) {
        const [rx, ry, sc] = size[s];
        b.draw(b.poly([[x, y + ry - 0.5], [x - 2, y + ry + 2.5], [x + 2, y + ry + 2.5]]), fill, INK, 0.5);
        b.draw(b.ellipse(x, y, rx, ry), fill, INK, 0.7);
        b.draw(b.ellipse(x - rx * 0.4, y - ry * 0.45, rx * 0.16, ry * 0.22, -25), '#fff', 'none', 0);
        b.text(x, y + 1, String(sc), Math.min(6, rx * 0.6), '#666', 'font-weight="700"');
      }
      return b.done();
    },
  },
  {
    key: 'alien',
    name: 'Alien',
    description: 'A friendly visitor. Pupils and antenna tips score 10, the eyes 5, the head 2, the body 1.',
    build(cx, cy) {
      const b = new B(cx, cy);
      const eyes = [[-25, -2, 20], [25, -2, -20]], tips = [[-46, -80], [46, -80]];
      for (const [x, y] of eyes) b.zone(b.circle(x, y + 1, 5), 10).aim(x, y + 1);
      for (const [x, y] of tips) b.zone(b.circle(x, y, 7), 10).aim(x, y);
      for (const [x, y, rot] of eyes) b.zone(b.ellipse(x, y, 18, 11, rot), 5);
      b.zone(b.ellipse(0, 8, 58, 60), 2).zone(b.poly([[-22, 64], [22, 64], [48, 94], [-48, 94]]), 1);
      b.draw(b.poly([[-22, 64], [22, 64], [48, 94], [-48, 94]]), PASTEL.lilac);
      for (const [x, y] of tips) b.path((X, Y) => `M${f(X + x * 0.5)} ${f(Y - 44)}Q${f(X + x * 0.8)} ${f(Y - 60)} ${f(X + x)} ${f(Y + y + 7)}`, `stroke="${INK}" stroke-width="1.2" fill="none"`);
      b.draw(b.ellipse(0, 8, 58, 60), PASTEL.mint, INK, 0.8);
      for (const [x, y] of tips) b.draw(b.circle(x, y, 7), PASTEL.pink, INK, 0.7);
      for (const [x, y, rot] of eyes) b.draw(b.ellipse(x, y, 18, 11, rot), '#fff', INK, 0.8).draw(b.circle(x, y + 1, 5), '#b9c4ff', INK, 0.5);
      b.draw(b.circle(-38, 22, 6), PASTEL.pink, 'none', 0).draw(b.circle(38, 22, 6), PASTEL.pink, 'none', 0);
      b.path((X, Y) => `M${f(X - 14)} ${f(Y + 30)}Q${f(X)} ${f(Y + 42)} ${f(X + 14)} ${f(Y + 30)}`, `stroke="${INK}" stroke-width="0.9" fill="none" stroke-linecap="round"`);
      b.text(0, -36, '2', 4.5).text(-25, 14, '5', 4.5).text(25, 14, '5', 4.5).text(0, 82, '1', 4.5).text(-46, -91.5, '10', 3.6).text(46, -91.5, '10', 3.6);
      return b.done();
    },
  },
  {
    key: 'ace',
    name: 'Ace of spades',
    description: 'A playing card. The big spade scores 10, the card 1, and each tiny corner spade a bonus 25.',
    build(cx, cy) {
      const b = new B(cx, cy);
      const big = spade(0, -8, 2.9), tl = spade(-50, -58, 0.42), br = spade(50, 58, 0.42, true);
      for (const part of [...tl, ...br]) b.zone(b.poly(part), 25);
      b.aim(0, -8).aim(-50, -58).aim(50, 58);
      for (const part of big) b.zone(b.poly(part), 10);
      b.zone(b.rect(-62, -88, 124, 176), 1);
      b.draw(b.rect(-62, -88, 124, 176, 6), '#fff', INK, 0.8);
      for (const [body, stem] of [big, tl, br]) b.draw(b.poly(stem), '#d9d9e2', INK, 0.6).draw(b.poly(body), '#d9d9e2', INK, 0.6);
      b.text(-50, -76, 'A', 11, INK, 'font-weight="700"');
      b.text(50, 76, 'A', 11, INK, `font-weight="700" transform="rotate(180 ${f(cx + 50)} ${f(cy + 76)})"`);
      b.text(0, 70, '10', 5).text(-36, -58, '25', 3.6).text(36, 58, '25', 3.6);
      return b.done();
    },
  },
];
