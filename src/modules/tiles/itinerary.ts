import type { TileProps } from '../../contracts/tiles.ts';
import { tween } from './anim.ts';
import { C, MIN_PX, font } from './tokens.ts';
import type { Box } from './frame.ts';
import { fitText } from './frame.ts';

const MAX = 5;
const STEP = 46;

/** Vertical timeline of ≤5 steps: time, dot on the line, title (detail is appended to title on one line; fitText shrinks to 24 px, then truncates with "…"). */
export function itineraryBody(ctx: CanvasRenderingContext2D, b: Box, now: number, p: TileProps['Itinerary'], key: string): void {
  const steps = p.steps.slice(0, MAX);
  if (!steps.length) return;
  ctx.font = font(MIN_PX, 700);
  const TIME_W = Math.min(Math.max(...steps.map((s) => ctx.measureText(s.time).width)) + 4, b.w * 0.4);
  const lx = b.x + TIME_W + 16;
  const ly = (i: number): number => b.y + 20 + i * STEP;
  // the line grows to the last step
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
