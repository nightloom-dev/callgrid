// Tweens and the tile lifecycle by key. State lives in the module: draw(ctx, spec, now) has no side inputs.
// Time always comes in as the now parameter (ms); Date.now() is never read.
const TWEEN_MS = 300;
const ENTER_MS = 500;
export const EXIT_MS = 600;

export const easeOut = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

let live = false;
/** Mark: something animates in this frame (ADR-0006), draw will return true. */
export const animating = (): void => { live = true; };
/** Read and reset the mark: drawFrame calls it before and after body. */
export function takeAnimating(): boolean { const v = live; live = false; return v; }

interface Tw { from: number; to: number; t0: number }
const tweens = new Map<string, Tw>();
const born = new Map<string, number>();
const exits = new Map<string, number>();

/** Smoothly moves a number toward target; the first value is not animated (tile entry is animated separately). */
export function tween(id: string, target: number, now: number, ms = TWEEN_MS): number {
  let e = tweens.get(id);
  if (!e) { e = { from: target, to: target, t0: now }; tweens.set(id, e); return target; }
  const cur = (): number => e!.from + (e!.to - e!.from) * easeOut((now - e!.t0) / ms);
  if (e.to !== target) { e.from = cur(); e.to = target; e.t0 = now; }
  if (now - e.t0 < ms) animating();
  return cur();
}

/** Entry progress 0..1 (the key's first frame = start). */
export function enterProgress(key: string, now: number): number {
  if (!born.has(key)) born.set(key, now);
  const t = Math.min(1, (now - born.get(key)!) / ENTER_MS);
  if (t < 1) animating();
  return t;
}

/** Start the exit ("👋" 600 ms). */
export function startExit(key: string, now: number): void { if (!exits.has(key)) exits.set(key, now); }
/** Exit progress 0..1, null — the tile is not leaving. */
export function exitProgress(key: string, now: number): number | null {
  const t0 = exits.get(key);
  return t0 === undefined ? null : Math.min(1, (now - t0) / EXIT_MS);
}
/** Forget the key's state (after the exit). */
export function forget(key: string): void {
  born.delete(key); exits.delete(key);
  for (const id of tweens.keys()) if (id.startsWith(`${key}\0`)) tweens.delete(id);
}
