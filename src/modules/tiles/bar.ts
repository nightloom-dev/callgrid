import type { TileProps } from '../../contracts/tiles.ts';
import { tween } from './anim.ts';
import { C, MIN_PX } from './tokens.ts';
import type { Box } from './frame.ts';
import { fitText } from './frame.ts';

const MAX_BARS = 6;
const ROW = 38;
const LABEL_W = 150;
const VALUE_W = 100;

const fmt = (v: number, unit = ''): string => `${Number.isInteger(v) ? v : v.toFixed(1)}${unit}`;

/** ≤ 6 баров по убыванию; высота/позиция/масштаб — твины, поэтому Mute/Kick плавно пересчитывает и пересортировывает. */
export function barBody(ctx: CanvasRenderingContext2D, b: Box, now: number, p: TileProps['BarChart'], key: string): void {
  const items = p.labels.slice(0, MAX_BARS).map((label, i) => ({ label, v: p.values[i] ?? 0 }));
  const ranked = [...items].sort((a, c) => c.v - a.v);
  const leader = p.highlight ?? ranked[0]?.label;
  const max = tween(`${key}\0max`, Math.max(...items.map((i) => i.v), 0), now) || 1;
  const bw = b.w - LABEL_W - VALUE_W;
  for (const it of items) {
    const v = tween(`${key}\0v:${it.label}`, it.v, now);
    const y = b.y + tween(`${key}\0y:${it.label}`, ranked.indexOf(it) * ROW, now);
    const color = it.label === leader ? C.leader : C.neutral;
    fitText(ctx, it.label, b.x, y + 28, LABEL_W - 8, MIN_PX, 400, C.text);
    const w = Math.max(6, (bw * Math.max(0, v)) / max);
    ctx.save();
    if (it.label === leader) { ctx.shadowColor = C.leader; ctx.shadowBlur = 14; }
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(b.x + LABEL_W, y + 4, w, 28, 8); ctx.fill();
    ctx.restore();
    fitText(ctx, fmt(v, p.unit), b.x + LABEL_W + w + 8, y + 28, VALUE_W - 8 + (bw - w), MIN_PX, 700, color);
  }
}
