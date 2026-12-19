import type { TileProps } from '../../contracts/tiles.ts';
import { animating, tween } from './anim.ts';
import { C, MIN_PX } from './tokens.ts';
import type { Box } from './frame.ts';
import { fitText } from './frame.ts';

const BARS = 24;

/** FilterToggle: огромный тумблер ON/OFF, источник, живая волна голоса. Muted — тумблер гаснет, волна ложится. */
export function toggleBody(ctx: CanvasRenderingContext2D, b: Box, now: number, p: TileProps['FilterToggle'], key: string): void {
  const k = tween(`${key}\0on`, p.on ? 1 : 0, now);
  const loud = tween(`${key}\0loud`, p.on && p.speaking ? 1 : 0, now);
  const [pw, ph] = [160, 80];
  ctx.fillStyle = k > 0.5 ? C.leader : '#1B2236';
  ctx.beginPath(); ctx.roundRect(b.x, b.y + 4, pw, ph, ph / 2); ctx.fill();
  ctx.fillStyle = C.text;
  ctx.beginPath(); ctx.arc(b.x + ph / 2 + (pw - ph) * k, b.y + 4 + ph / 2, ph / 2 - 8, 0, Math.PI * 2); ctx.fill();
  fitText(ctx, p.on ? 'ON' : 'OFF', b.x + pw + 24, b.y + 76, 150, 72, 700, p.on ? C.leader : C.outsiderText);
  if (p.source) fitText(ctx, p.source, b.x + pw + 190, b.y + 52, b.w - pw - 190, MIN_PX, 400, C.neutral);
  // волна: 24 столбика, амплитуда — по времени; без голоса — ровная линия
  if (loud > 0) animating();
  const bw = b.w / BARS, mid = b.y + 160;
  ctx.fillStyle = C.neutral;
  for (let i = 0; i < BARS; i++) {
    const a = 0.5 + 0.5 * Math.sin(now / 90 + i * 1.3) * Math.sin(now / 230 + i * 0.7);
    const h = 4 + loud * a * 60;
    ctx.beginPath(); ctx.roundRect(b.x + i * bw + 3, mid - h / 2, bw - 6, h, 3); ctx.fill();
  }
}
