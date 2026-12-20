// Твины и жизненный цикл плитки по key. Состояние — в модуле: draw(ctx, spec, now) без побочных входов.
// Время всегда приходит параметром now (мс), Date.now() не читаем.
const TWEEN_MS = 300;
const ENTER_MS = 500;
export const EXIT_MS = 600;

export const easeOut = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

let live = false;
/** Отметить: в этом кадре что-то анимируется (ADR-0006), draw вернёт true. */
export const animating = (): void => { live = true; };
/** Прочитать и сбросить отметку: drawFrame зовёт до и после body. */
export function takeAnimating(): boolean { const v = live; live = false; return v; }

interface Tw { from: number; to: number; t0: number }
const tweens = new Map<string, Tw>();
const born = new Map<string, number>();
const exits = new Map<string, number>();

/** Плавно ведёт число к target; первое значение — без анимации (вход плитки анимируется отдельно). */
export function tween(id: string, target: number, now: number, ms = TWEEN_MS): number {
  let e = tweens.get(id);
  if (!e) { e = { from: target, to: target, t0: now }; tweens.set(id, e); return target; }
  const cur = (): number => e!.from + (e!.to - e!.from) * easeOut((now - e!.t0) / ms);
  if (e.to !== target) { e.from = cur(); e.to = target; e.t0 = now; }
  if (now - e.t0 < ms) animating();
  return cur();
}

/** Прогресс входа 0..1 (первый кадр ключа = старт). */
export function enterProgress(key: string, now: number): number {
  if (!born.has(key)) born.set(key, now);
  const t = Math.min(1, (now - born.get(key)!) / ENTER_MS);
  if (t < 1) animating();
  return t;
}

/** Запустить выход («👋» 600 мс). */
export function startExit(key: string, now: number): void { if (!exits.has(key)) exits.set(key, now); }
/** Прогресс выхода 0..1, null — плитка не уходит. */
export function exitProgress(key: string, now: number): number | null {
  const t0 = exits.get(key);
  return t0 === undefined ? null : Math.min(1, (now - t0) / EXIT_MS);
}
/** Забыть состояние ключа (после выхода). */
export function forget(key: string): void {
  born.delete(key); exits.delete(key);
  for (const id of tweens.keys()) if (id.startsWith(`${key}\0`)) tweens.delete(id);
}
