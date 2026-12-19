import type { TileProps } from '../../contracts/tiles.ts';
import { tween } from './anim.ts';
import { C, MIN_PX } from './tokens.ts';
import type { Box } from './frame.ts';
import { fitText } from './frame.ts';

function money(v: number, currency = 'USD'): string {
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(v); }
  catch { return `${v} ${currency}`; } // неизвестный код валюты
}

const fmtScore = (s: number): string => (Number.isInteger(s) ? String(s) : s.toFixed(1));

const wc = (...s: (string | number | undefined)[]): number =>
  s.filter((x) => x !== undefined).join(' ').split(/\s+/).filter(Boolean).length;
const cardWords = (p: TileProps['ComparisonCard']): number => wc(p.name, p.price, p.score, p.badge, ...p.pros, ...p.cons);

/** AC-18: ≤ 12 слов. Лишние чипы отбрасываем с конца (сначала из длинного списка, при равенстве — минусы); без чипов всё ещё много — имя до 2 слов. */
export function fitCardWords(p: TileProps['ComparisonCard'], max = 12): TileProps['ComparisonCard'] {
  const q = { ...p, pros: p.pros.slice(0, 2), cons: p.cons.slice(0, 2) };
  while (cardWords(q) > max && q.pros.length + q.cons.length > 0) (q.pros.length > q.cons.length ? q.pros : q.cons).pop();
  if (cardWords(q) > max) q.name = q.name.split(/\s+/).slice(0, 2).join(' ');
  return q;
}

const BADGE: Record<string, string> = { TOP: C.leader, OUT: C.outsiderText };

/** Цена крупно, кольцо оценки 0–10, бейдж, 2 плюса / 2 минуса чипами. Фото — не рисуем (нет загрузчика в ADR). */
export function cardBody(ctx: CanvasRenderingContext2D, b: Box, now: number, p: TileProps['ComparisonCard'], key: string): void {
  if (p.price !== undefined) fitText(ctx, money(p.price, p.currency), b.x, b.y + 62, b.w - 130, 72, 700, C.text);
  if (p.score !== undefined) {
    const s = Math.min(10, Math.max(0, tween(`${key}\0score`, p.score, now)));
    const cx = b.x + b.w - 48, cy = b.y + 48;
    ctx.lineWidth = 10; ctx.lineCap = 'round';
    ctx.strokeStyle = '#1B2236'; ctx.beginPath(); ctx.arc(cx, cy, 40, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = C.leader; ctx.beginPath(); ctx.arc(cx, cy, 40, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * s) / 10); ctx.stroke();
    fitText(ctx, fmtScore(s), cx, cy + 9, 56, MIN_PX, 700, C.text, 'center');
  }
  if (p.badge) {
    ctx.font = `700 ${MIN_PX}px Inter, sans-serif`;
    const w = Math.min(160, ctx.measureText(p.badge).width + 24);
    ctx.fillStyle = BADGE[p.badge] ?? C.neutral; ctx.beginPath(); ctx.roundRect(b.x, b.y + 76, w, 34, 17); ctx.fill();
    fitText(ctx, p.badge, b.x + 12, b.y + 101, w - 16, MIN_PX, 700, C.bg);
  }
  const colW = b.w / 2 - 8;
  const chips = (items: string[], x: number, sign: string, fill: string): void => items.slice(0, 2).forEach((t, i) => {
    const y = b.y + 124 + i * 46;
    ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, colW, 38, 19); ctx.fill();
    fitText(ctx, `${sign} ${t}`, x + 14, y + 28, colW - 28, MIN_PX, 400, C.bg);
  });
  chips(p.pros, b.x, '+', C.leader);
  chips(p.cons, b.x + b.w / 2 + 8, '−', C.outsiderText);
}
