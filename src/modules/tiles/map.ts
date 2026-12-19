import type { TileProps } from '../../contracts/tiles.ts';
import { tween } from './anim.ts';
import { C, MIN_PX } from './tokens.ts';
import type { Box } from './frame.ts';
import { fitText } from './frame.ts';

const LABELS = 4; // подписи только у первых пинов: ≥24 px текст на 592×232 иначе налезает
const PAD = 28;

/** Стилизованная карта: сетка вместо тайлов, пины проецируются в bbox (широта сжата cos(lat)). */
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
  const pulse = 0.5 + 0.5 * Math.sin(now / 300);
  pts.forEach((q, i) => {
    ctx.fillStyle = C.leader; ctx.globalAlpha = 0.15 + 0.2 * pulse; // «горящий» ореол
    ctx.beginPath(); ctx.arc(q.x, q.y, 18, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(q.x, q.y, 8, 0, Math.PI * 2); ctx.fill();
    if (i >= LABELS) return;
    const right = q.x < b.x + b.w * 0.6;
    const name = pins[i]!.tag ? `${pins[i]!.name} · ${pins[i]!.tag}` : pins[i]!.name;
    fitText(ctx, name, q.x + (right ? 22 : -22), q.y + 8, right ? b.x + b.w - q.x - 30 : q.x - b.x - 30, MIN_PX, 700, C.text, right ? 'left' : 'right');
  });
}
