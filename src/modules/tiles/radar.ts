import type { TileProps } from '../../contracts/tiles.ts';
import { tween } from './anim.ts';
import { C, MIN_PX } from './tokens.ts';
import type { Box } from './frame.ts';
import { fitText } from './frame.ts';

const SERIES_COLOR = [C.leader, C.neutral, C.outsider];
const R = 76;

/** Radar: 3–6 axes, ≤ 3 series; values are normalised to the maximum and morph smoothly. */
export function radarBody(ctx: CanvasRenderingContext2D, b: Box, now: number, p: TileProps['Radar'], key: string): void {
  const axes = p.axes.slice(0, 6);
  const n = axes.length;
  if (n < 3) return;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const ang = (i: number): number => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i: number, f: number): [number, number] => [cx + Math.cos(ang(i)) * R * f, cy + Math.sin(ang(i)) * R * f];
  const poly = (f: (i: number) => number): void => {
    ctx.beginPath();
    for (let i = 0; i < n; i++) { const [x, y] = pt(i, f(i)); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.closePath();
  };
  ctx.strokeStyle = '#1B2236'; ctx.lineWidth = 2;
  for (const f of [0.5, 1]) { poly(() => f); ctx.stroke(); }
  const series = p.series.slice(0, 3);
  const max = Math.max(1e-9, ...series.flatMap((s) => s.values.slice(0, n)));
  series.forEach((s, si) => {
    const v = (i: number): number => tween(`${key}\0r${si}.${i}`, Math.max(0, (s.values[i] ?? 0) / max), now);
    poly(v);
    ctx.globalAlpha = 0.25; ctx.fillStyle = SERIES_COLOR[si]!; ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = SERIES_COLOR[si]!; ctx.lineWidth = 3; ctx.stroke();
  });
  // legend: colour → series name, top left
  series.forEach((s, si) => {
    const y = b.y + MIN_PX + si * (MIN_PX + 4);
    ctx.fillStyle = SERIES_COLOR[si]!; ctx.fillRect(b.x, y - 16, 16, 16);
    fitText(ctx, s.name, b.x + 24, y, 140, MIN_PX, 400, C.text);
  });
  axes.forEach((a, i) => {
    const [x, y] = pt(i, 1);
    const c = Math.cos(ang(i)), s = Math.sin(ang(i));
    const align: CanvasTextAlign = Math.abs(c) < 0.3 ? 'center' : c > 0 ? 'left' : 'right';
    const room = align === 'center' ? b.w / 2 : c > 0 ? b.x + b.w - x - 12 : x - b.x - 12;
    fitText(ctx, a, x + c * 12, y + s * 12 + (s > 0.3 ? MIN_PX : s < -0.3 ? 0 : 8), room, MIN_PX, 400, C.text, align);
  });
}
