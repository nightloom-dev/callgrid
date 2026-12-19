import type { TileProps } from '../../contracts/tiles.ts';
import { tween } from './anim.ts';
import { C, MIN_PX, SAFE, W } from './tokens.ts';
import type { Box } from './frame.ts';
import { fitText } from './frame.ts';
import { STATE_COLOR, spinner, usd } from './tool.ts';

const MAX_ROWS = 4;

export function switchboardBody(ctx: CanvasRenderingContext2D, b: Box, now: number, p: TileProps['MonidSwitchboard'], key: string): void {
  const spent = tween(`${key}\0spent`, p.spentUsd, now);
  const frac = tween(`${key}\0cap`, p.capUsd > 0 ? Math.min(1, p.spentUsd / p.capUsd) : 0, now);
  const lw = 280;
  // слева: итог, полоска cap, режим, токены
  fitText(ctx, usd(spent), b.x, b.y + 56, lw, 72, 700, C.leader);
  ctx.fillStyle = '#1B2236'; ctx.beginPath(); ctx.roundRect(b.x, b.y + 72, lw, 12, 6); ctx.fill();
  ctx.fillStyle = frac > 0.8 ? C.outsider : C.leader; ctx.beginPath(); ctx.roundRect(b.x, b.y + 72, Math.max(12, lw * frac), 12, 6); ctx.fill();
  fitText(ctx, p.mode === 'paid' ? 'PAID' : '$0-ONLY', b.x, b.y + 118, lw, MIN_PX, 700, p.mode === 'paid' ? C.neutral : C.leader);
  fitText(ctx, `${p.llmTokensLastAction} LLM tokens`, b.x, b.y + 150, lw, MIN_PX, 400, C.text);
  // справа: строки инструментов
  const rx = b.x + lw + 24;
  const rw = W - SAFE - rx;
  p.rows.slice(0, MAX_ROWS).forEach((r, i) => {
    const y = b.y + 24 + i * 34;
    const color = STATE_COLOR[r.state];
    if (r.state === 'running' || r.state === 'knocking') spinner(ctx, rx + 8, y - 8, 8, now, color);
    else { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(rx + 8, y - 8, 8, 0, Math.PI * 2); ctx.fill(); }
    fitText(ctx, r.tool, rx + 28, y, rw - 28 - 90, MIN_PX, 400, C.text);
    fitText(ctx, r.ms !== undefined ? `${Math.round(r.ms)} ms` : usd(r.priceUsd), rx + rw, y, 90, MIN_PX, 400, C.neutral, 'right');
  });
  // тикер программы — последняя строка
  const last = p.ticker.at(-1);
  if (last) { fitText(ctx, last, b.x, b.y + 196, b.w, MIN_PX, 400, C.neutral); }
}
