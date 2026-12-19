import type { TileProps } from '../../contracts/tiles.ts';
import { tween } from './anim.ts';
import { C, MIN_PX, MONO, SAFE, W } from './tokens.ts';
import type { Box } from './frame.ts';
import { fitText } from './frame.ts';
import { STATE_COLOR, spinner, usd } from './tool.ts';

const SLOTS = 6; // строк по 30 px; при переполнении — SLOTS-1 строк и «+N» с суммой скрытых (итог сходится)
const STEP = 30;

export function switchboardBody(ctx: CanvasRenderingContext2D, b: Box, now: number, p: TileProps['MonidSwitchboard'], key: string): void {
  const spent = tween(`${key}\0spent`, p.spentUsd, now);
  const frac = tween(`${key}\0cap`, p.capUsd > 0 ? Math.min(1, p.spentUsd / p.capUsd) : 0, now);
  const lw = 300;
  // слева: итог (72 px Inter Bold ≈ 290 px), полоска cap, режим, токены
  fitText(ctx, usd(spent), b.x, b.y + 56, lw, 72, 700, C.leader);
  ctx.fillStyle = '#1B2236'; ctx.beginPath(); ctx.roundRect(b.x, b.y + 72, lw, 12, 6); ctx.fill();
  ctx.fillStyle = frac > 0.8 ? C.outsider : C.leader; ctx.beginPath(); ctx.roundRect(b.x, b.y + 72, Math.max(12, lw * frac), 12, 6); ctx.fill();
  fitText(ctx, p.mode === 'paid' ? 'PAID' : '$0-ONLY', b.x, b.y + 118, lw, MIN_PX, 700, p.mode === 'paid' ? C.neutral : C.leader);
  fitText(ctx, `${p.llmTokensLastAction} LLM tokens`, b.x, b.y + 150, lw, MIN_PX, 400, C.text);
  // справа: строки инструментов (значение — 112 px: «2050 ms», «$0.0800»)
  const rx = b.x + lw + 16;
  const rw = W - SAFE - rx;
  const vw = 112;
  const over = p.rows.length > SLOTS;
  const shown = over ? p.rows.slice(0, SLOTS - 1) : p.rows;
  const row = (i: number, name: string, value: string): void => {
    const y = b.y + 20 + i * STEP;
    fitText(ctx, name, rx + 24, y, rw - 24 - vw - 8, MIN_PX, 400, C.text);
    fitText(ctx, value, rx + rw, y, vw, MIN_PX, 400, C.neutral, 'right');
  };
  shown.forEach((r, i) => {
    const y = b.y + 20 + i * STEP;
    const color = STATE_COLOR[r.state];
    if (r.state === 'running' || r.state === 'knocking') spinner(ctx, rx + 8, y - 8, 8, now, color);
    else { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(rx + 8, y - 8, 8, 0, Math.PI * 2); ctx.fill(); }
    row(i, r.tool, r.ms !== undefined ? `${Math.round(r.ms)} ms` : usd(r.priceUsd));
  });
  if (over) {
    const hidden = p.rows.slice(SLOTS - 1);
    row(SLOTS - 1, `+${hidden.length} more`, usd(hidden.reduce((s, r) => s + (r.costUsd ?? 0), 0)));
  }
  // тикер программы — последняя строка, моноширинный (AC-11)
  const last = p.ticker.at(-1);
  if (last) fitText(ctx, last, b.x, b.y + 214, b.w, MIN_PX, 400, C.neutral, 'left', MONO);
}
