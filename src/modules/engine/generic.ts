// Универсальный рендерер плитки для видов, у которых ещё нет своего (SPEC §7): вид, заголовок, 2–3 числа крупно.
import type { TileSpec } from '../../contracts/tiles.ts';

const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(2));

/** До 3 пар «подпись → число»: числовые поля props, у числовых массивов — последнее значение; строка `value`/`center`/`delta` — как есть. */
export function headline(props: object): [string, string][] {
  const out: [string, string][] = [];
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'number') out.push([k, fmt(v)]);
    else if (Array.isArray(v) && typeof v.at(-1) === 'number') out.push([k, fmt(v.at(-1))]);
    else if (typeof v === 'string' && /^(value|center|delta)$/.test(k)) out.push([k, v]);
  }
  return out.slice(0, 3);
}

const titleOf = (p: Record<string, unknown>, kind: string): string =>
  [p.title, p.name, p.label, p.headline].find((x): x is string => typeof x === 'string') ?? kind;

export function drawGeneric(ctx: CanvasRenderingContext2D, spec: TileSpec): void {
  const p = spec.props as unknown as Record<string, unknown>;
  ctx.fillStyle = '#0B0F1A'; ctx.fillRect(0, 0, 640, 360);
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.fillStyle = '#8BA4FF';
  ctx.font = '700 24px sans-serif'; ctx.fillText(spec.kind, 24, 48);
  ctx.fillStyle = '#F5F7FF'; ctx.font = '700 28px sans-serif'; ctx.fillText(titleOf(p, spec.kind).slice(0, 40), 24, 92, 592);
  headline(spec.props).forEach(([k, v], i) => {
    const y = 160 + i * 68;
    ctx.fillStyle = '#F5F7FF'; ctx.font = '700 56px sans-serif'; ctx.fillText(v, 24, y, 360);
    ctx.fillStyle = '#8BA4FF'; ctx.font = '400 24px sans-serif'; ctx.fillText(k, 400, y, 216);
  });
}
