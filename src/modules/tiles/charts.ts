// Плитки Б: LineChart и Donut (SPEC §7). Числа — твины 300 мс (anim.tween), ключи состояния — `${key}\0…`.
import type { TileProps } from '../../contracts/tiles.ts';
import { tween } from './anim.ts';
import { C, MIN_PX } from './tokens.ts';
import type { Box } from './frame.ts';
import { fitText } from './frame.ts';

const fmt = (v: number): string => (Number.isInteger(v) ? String(v) : v.toFixed(1));
const PALETTE = [C.neutral, C.leader, C.outsider, '#F5C26B', '#B48CFF'];

export function lineBody(ctx: CanvasRenderingContext2D, b: Box, now: number, p: TileProps['LineChart'], key: string): void {
  const n = Math.min(p.values.length, p.labels.length || p.values.length);
  if (n === 0) return;
  const vals = p.values.slice(0, n).map((v, i) => tween(`${key}\0v${i}`, v, now));
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const last = vals[n - 1]!;
  const bw = 156; // бейдж дельты справа
  fitText(ctx, `${fmt(Math.round(last * 10) / 10)}${p.unit ?? ''}`, b.x, b.y + 56, b.w - bw - 8, 72, 700, C.text);
  if (p.delta) {
    // красный текст — C.outsiderText (AC-18); минус = аутсайдер
    const col = p.delta.trim().startsWith('-') ? C.outsiderText : C.leader;
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(b.x + b.w - bw, b.y + 12, bw, 40, 20); ctx.fill();
    fitText(ctx, p.delta, b.x + b.w - bw / 2, b.y + 41, bw - 24, MIN_PX, 700, C.bg, 'center');
  }
  const cx0 = b.x + 8, cx1 = b.x + b.w - 16, cy0 = b.y + 76, cy1 = b.y + 188;
  const px = (i: number): number => (n === 1 ? (cx0 + cx1) / 2 : cx0 + ((cx1 - cx0) * i) / (n - 1));
  const py = (v: number): number => cy1 - ((v - lo) / span) * (cy1 - cy0);
  const path = (): void => { ctx.beginPath(); vals.forEach((v, i) => (i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v)))); };
  // заливка-градиент под линией
  const g = ctx.createLinearGradient(0, cy0, 0, cy1);
  g.addColorStop(0, `${C.neutral}66`); g.addColorStop(1, `${C.neutral}00`);
  path(); ctx.lineTo(px(n - 1), cy1); ctx.lineTo(px(0), cy1); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
  path(); ctx.strokeStyle = C.neutral; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.stroke();
  // точка-последнее
  ctx.fillStyle = C.leader; ctx.beginPath(); ctx.arc(px(n - 1), py(last), 8, 0, Math.PI * 2); ctx.fill();
  // подписи: первая и последняя (≥24 px)
  if (p.labels.length) {
    fitText(ctx, p.labels[0]!, b.x, b.y + 222, b.w / 2 - 8, MIN_PX, 400, C.neutral);
    if (n > 1) fitText(ctx, p.labels[n - 1]!, b.x + b.w, b.y + 222, b.w / 2 - 8, MIN_PX, 400, C.neutral, 'right');
  }
}

export function donutBody(ctx: CanvasRenderingContext2D, b: Box, now: number, p: TileProps['Donut'], key: string): void {
  const n = Math.min(p.values.length, PALETTE.length);
  const vals = p.values.slice(0, n).map((v, i) => Math.max(0, tween(`${key}\0v${i}`, v, now)));
  const total = vals.reduce((s, v) => s + v, 0);
  const R = 104, th = 22, cx = b.x + R + 4, cy = b.y + b.h / 2;
  ctx.lineWidth = th; ctx.lineCap = 'butt';
  ctx.strokeStyle = '#1B2236'; ctx.beginPath(); ctx.arc(cx, cy, R - th / 2, 0, Math.PI * 2); ctx.stroke();
  let a = -Math.PI / 2;
  vals.forEach((v, i) => {
    if (total <= 0 || v <= 0) return;
    const d = (v / total) * Math.PI * 2;
    ctx.strokeStyle = PALETTE[i]!; ctx.beginPath(); ctx.arc(cx, cy, R - th / 2, a, a + Math.max(0, d - 0.03)); ctx.stroke();
    a += d;
  });
  // центр: большое число (72 → сжимается под внутренний диаметр)
  const center = p.center ?? (total > 0 ? fmt(Math.round(total * 10) / 10) : '');
  fitText(ctx, center, cx, cy + 26, 2 * (R - th) - 12, 72, 700, C.text, 'center');
  // легенда
  const lx = cx + R + 28, lw = b.x + b.w - lx;
  p.labels.slice(0, n).forEach((l, i) => {
    const y = b.y + 48 + i * 40;
    ctx.fillStyle = PALETTE[i]!; ctx.beginPath(); ctx.arc(lx + 8, y - 8, 8, 0, Math.PI * 2); ctx.fill();
    fitText(ctx, l, lx + 28, y, lw - 28, MIN_PX, 400, C.text);
  });
}
