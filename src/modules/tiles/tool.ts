import type { TileProps, ToolState } from '../../contracts/tiles.ts';
import { C, MIN_PX, W, font } from './tokens.ts';
import { animating } from './anim.ts';
import type { Box } from './frame.ts';
import { fitText } from './frame.ts';

export const STATE_COLOR: Record<ToolState, string> = {
  knocking: C.neutral, running: C.neutral, done: C.leader, empty: C.neutral,
  denied: C.outsiderText, failed: C.outsiderText, stopped: C.outsiderText, blocked: C.outsiderText,
};
export const usd = (v: number): string => `$${v.toFixed(4)}`;
const busy = (s: ToolState): boolean => s === 'knocking' || s === 'running';

export function spinner(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, now: number, color: string): void {
  animating();
  const a = now / 200;
  ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy, r, a, a + Math.PI * 1.4); ctx.stroke();
}

export function toolBody(ctx: CanvasRenderingContext2D, b: Box, now: number, p: TileProps['Tool']): void {
  const color = STATE_COLOR[p.state];
  fitText(ctx, p.capability, b.x, b.y + 24, b.w, MIN_PX, 400, C.text);
  fitText(ctx, usd(p.priceUsd), b.x, b.y + 110, b.w - 120, 72, 700, C.text);
  if (p.p50Ms !== undefined) fitText(ctx, `p50 ${Math.round(p.p50Ms)} ms`, b.x, b.y + 150, b.w, MIN_PX, 400, C.neutral);
  const label = p.badge ?? p.state;
  ctx.font = font(MIN_PX, 700);
  const bw = ctx.measureText(label).width + 32;
  ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(b.x, b.y + 170, bw, 40, 20); ctx.fill();
  fitText(ctx, label, b.x + 16, b.y + 199, bw, MIN_PX, 700, C.bg);
  if (busy(p.state)) spinner(ctx, W - 24 - 40, b.y + 80, 24, now, color);
}
