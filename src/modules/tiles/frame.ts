// Общий каркас: заголовок сверху, тело, нижняя строка; вход, выход, скелетон; подгонка текста.
import type { TileSpec } from '../../contracts/tiles.ts';
import { animating, takeAnimating, enterProgress, exitProgress, easeOut, EXIT_MS } from './anim.ts';
import { C, H, MIN_PX, SAFE, W, font } from './tokens.ts';

export interface Box { x: number; y: number; w: number; h: number }
const BODY: Box = { x: SAFE, y: SAFE + 40, w: W - 2 * SAFE, h: H - 2 * SAFE - 40 - 40 };

/** Текст в ширину maxW: сначала уменьшаем кегль до MIN_PX, потом режем с «…». Возвращает кегль. */
export function fitText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number,
  px: number, weight: 400 | 700 = 400, color: string = C.text, align: CanvasTextAlign = 'left', family?: string): number {
  let size = px;
  ctx.font = font(size, weight, family);
  while (size > MIN_PX && ctx.measureText(text).width > maxW) ctx.font = font(--size, weight, family);
  let s = text;
  while (s.length > 1 && ctx.measureText(text).width > maxW) { s = s.slice(0, -1); text = `${s.trimEnd()}…`; }
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
  return size;
}

function skeleton(ctx: CanvasRenderingContext2D, b: Box, now: number): void {
  animating();
  ctx.globalAlpha = 0.15 + 0.15 * (0.5 + 0.5 * Math.sin(now / 250));
  ctx.fillStyle = C.neutral;
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.roundRect(b.x, b.y + i * 56, b.w * (1 - i * 0.2), 40, 10); ctx.fill(); }
  ctx.globalAlpha = 1;
}

/** Рисует каркас и вызывает body для готового тела (для partial — скелетон). true — анимация идёт (ADR-0006). */
export function drawFrame(ctx: CanvasRenderingContext2D, spec: TileSpec, now: number, title: string, footer: string,
  body: (ctx: CanvasRenderingContext2D, b: Box, now: number) => void): boolean {
  takeAnimating();
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  const out = exitProgress(spec.key, now);
  if (out !== null) {
    ctx.globalAlpha = 1 - easeOut(out);
    ctx.font = font(120); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = C.text;
    ctx.fillText('👋', W / 2, H / 2 + Math.sin((out * EXIT_MS) / 100) * 8);
    ctx.globalAlpha = 1;
    return true;
  }
  const t = enterProgress(spec.key, now);
  // рамка рисуется по периметру
  const r = { x: 8, y: 8, w: W - 16, h: H - 16 };
  const perimeter = 2 * (r.w + r.h);
  ctx.strokeStyle = C.neutral; ctx.lineWidth = 3;
  ctx.setLineDash([perimeter * easeOut(t), perimeter]);
  ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 16); ctx.stroke();
  ctx.setLineDash([]);
  // заголовок печатается
  fitText(ctx, title.slice(0, Math.ceil(title.length * t)), SAFE, SAFE + 28, W - 2 * SAFE, 28, 700, C.neutral);
  ctx.globalAlpha = easeOut(t);
  if (spec.partial) skeleton(ctx, BODY, now); else body(ctx, BODY, now);
  if (footer) fitText(ctx, footer, SAFE, H - SAFE - 4, W - 2 * SAFE, MIN_PX, 400, C.neutral);
  ctx.globalAlpha = 1;
  return takeAnimating();
}

/** Число для плитки: целое как есть, иначе один знак после запятой. */
export const fmtNum = (v: number, unit = ''): string => `${Number.isInteger(v) ? v : v.toFixed(1)}${unit}`;
