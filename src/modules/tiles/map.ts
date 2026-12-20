import type { TileProps } from '../../contracts/tiles.ts';
import { animating, tween } from './anim.ts';
import { C, MIN_PX, font } from './tokens.ts';
import type { Box } from './frame.ts';
import { fitText } from './frame.ts';

const LABELS = 4; // labels only on the first pins: otherwise ≥24 px text overlaps on 592×232
const PAD = 28;
type Rect = { x: number; y: number; w: number; h: number };
const hit = (a: Rect, c: Rect): boolean => a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h;

/** Label right/left/above/below a pin: the first position inside the body that does not touch pins or already placed labels; otherwise no label. */
function placeLabels(ctx: CanvasRenderingContext2D, b: Box, pts: { x: number; y: number }[], names: string[]): void {
  const taken: Rect[] = pts.map((q) => ({ x: q.x - 18, y: q.y - 18, w: 36, h: 36 }));
  names.forEach((name, i) => {
    const q = pts[i]!;
    ctx.font = font(MIN_PX, 700);
    const w = ctx.measureText(name).width;
    const side = (x: number, y: number, align: CanvasTextAlign, avail: number) => {
      const lw = Math.min(w, avail);
      return { x, y, align, avail, r: { x: align === 'left' ? x : align === 'right' ? x - lw : x - lw / 2, y: y - MIN_PX, w: lw, h: MIN_PX + 6 } };
    };
    const half = 2 * Math.min(q.x - b.x, b.x + b.w - q.x) - 8;
    const cands = [
      side(q.x + 22, q.y + 8, 'left', b.x + b.w - q.x - 30),
      side(q.x - 22, q.y + 8, 'right', q.x - b.x - 30),
      side(q.x, q.y - 26, 'center', half),
      side(q.x, q.y + 50, 'center', half),
    ];
    const c = cands.find((k) => k.avail >= Math.min(w, 120) && k.r.x >= b.x && k.r.x + k.r.w <= b.x + b.w && k.r.y >= b.y && k.r.y + k.r.h <= b.y + b.h && !taken.some((t) => hit(k.r, t)));
    if (!c) return;
    taken.push(c.r);
    fitText(ctx, name, c.x, c.y, c.avail, MIN_PX, 700, C.text, c.align);
  });
}

/** Stylised map: a grid instead of tiles, pins are projected into the bbox (latitude scaled by cos(lat)). */
export function mapBody(ctx: CanvasRenderingContext2D, b: Box, now: number, p: TileProps['MapView'], key: string): void {
  ctx.fillStyle = '#111830'; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 12); ctx.fill();
  ctx.strokeStyle = '#1B2236'; ctx.lineWidth = 1;
  for (let i = 1; i < 8; i++) { const x = b.x + (b.w * i) / 8; ctx.beginPath(); ctx.moveTo(x, b.y); ctx.lineTo(x, b.y + b.h); ctx.stroke(); }
  for (let i = 1; i < 4; i++) { const y = b.y + (b.h * i) / 4; ctx.beginPath(); ctx.moveTo(b.x, y); ctx.lineTo(b.x + b.w, y); ctx.stroke(); }
  const pins = p.pins;
  if (!pins.length) return;
  const k = Math.cos((pins.reduce((s, q) => s + q.lat, 0) / pins.length) * Math.PI / 180);
  const xs = pins.map((q) => q.lng * k), ys = pins.map((q) => -q.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const iw = b.w - 2 * PAD, ih = b.h - 2 * PAD;
  const scale = Math.min(x1 > x0 ? iw / (x1 - x0) : Infinity, y1 > y0 ? ih / (y1 - y0) : Infinity);
  const s = Number.isFinite(scale) ? scale : 0;
  const pts = pins.map((_, i) => ({
    x: tween(`${key}\0x${i}`, b.x + b.w / 2 + (xs[i]! - (x0 + x1) / 2) * s, now),
    y: tween(`${key}\0y${i}`, b.y + b.h / 2 + (ys[i]! - (y0 + y1) / 2) * s, now),
  }));
  if (p.route && pts.length > 1) {
    ctx.strokeStyle = C.neutral; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.setLineDash([12, 8]);
    ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.stroke();
    ctx.setLineDash([]);
  }
  if (pts.length) animating();
  const pulse = 0.5 + 0.5 * Math.sin(now / 300);
  pts.forEach((q) => {
    ctx.fillStyle = C.leader; ctx.globalAlpha = 0.15 + 0.2 * pulse; // "glowing" halo
    ctx.beginPath(); ctx.arc(q.x, q.y, 18, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(q.x, q.y, 8, 0, Math.PI * 2); ctx.fill();
  });
  placeLabels(ctx, b, pts, pins.slice(0, LABELS).map((q) => (q.tag ? `${q.name} · ${q.tag}` : q.name)));
}
