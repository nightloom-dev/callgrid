import type { TileProps } from '../../contracts/tiles.ts';
import { tween } from './anim.ts';
import { C, MIN_PX } from './tokens.ts';
import type { Box } from './frame.ts';
import { fitText } from './frame.ts';

const MAX = 5;
const STEP = 46;
const TIME_W = 96;

/** Вертикальный таймлайн ≤5 шагов: время, точка на линии, заголовок (detail — только если один шаг-строка влезает). */
export function itineraryBody(ctx: CanvasRenderingContext2D, b: Box, now: number, p: TileProps['Itinerary'], key: string): void {
  const steps = p.steps.slice(0, MAX);
  if (!steps.length) return;
  const lx = b.x + TIME_W + 16;
  const ly = (i: number): number => b.y + 20 + i * STEP;
  // линия растёт до последнего шага
  const end = tween(`${key}\0end`, ly(steps.length - 1), now);
  ctx.strokeStyle = C.neutral; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(lx, ly(0)); ctx.lineTo(lx, end); ctx.stroke();
  steps.forEach((s, i) => {
    const y = ly(i);
    ctx.fillStyle = i === 0 ? C.leader : C.neutral;
    ctx.beginPath(); ctx.arc(lx, y - 8, 9, 0, Math.PI * 2); ctx.fill();
    fitText(ctx, s.time, b.x, y, TIME_W, MIN_PX, 700, C.neutral);
    fitText(ctx, s.detail ? `${s.title} · ${s.detail}` : s.title, lx + 24, y, b.x + b.w - lx - 24, MIN_PX, 400, C.text);
  });
}
