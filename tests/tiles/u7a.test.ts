import { beforeEach, describe, expect, it } from 'vitest';
import type { TileSpec } from '../../src/contracts/tiles.ts';
import { forget } from '../../src/modules/tiles/anim.ts';
import { tileRenderers } from '../../src/modules/tiles/index.ts';

// Recording texts and positions instead of a real canvas.
function rec() {
  const texts: { text: string; px: number; y: number }[] = [];
  const rects: { w: number; y: number }[] = [];
  const arcs: number[] = [];
  const st: Record<string, unknown> = { font: '', globalAlpha: 1 };
  const ctx = new Proxy(st, {
    get: (t, k: string) => {
      if (k in t) return t[k];
      const px = () => parseInt(String(t.font).split(' ')[1]!);
      if (k === 'measureText') return (s: string) => ({ width: s.length * px() * 0.55 });
      if (k === 'fillText') return (text: string, _x: number, y: number) => { texts.push({ text, px: px(), y }); };
      if (k === 'arc') return (_x: number, _y: number, _r: number, _a: number, end: number) => { arcs.push(end); };
      if (k === 'roundRect') return (_x: number, y: number, w: number) => { rects.push({ w, y }); };
      return () => {};
    },
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts, rects, arcs };
}

const bars = (values: number[]): TileSpec<'BarChart'> => ({
  key: 'bar', kind: 'BarChart', partial: false, displayName: 'Bars', role: 'view', order: 1,
  props: { title: 'Price', labels: ['Sony', 'AirPods', 'Bose'], values, unit: '$' },
});
const card = (over: Partial<TileSpec<'ComparisonCard'>['props']> = {}): TileSpec<'ComparisonCard'> => ({
  key: 'card', kind: 'ComparisonCard', partial: false, displayName: 'Sony', role: 'view', order: 2,
  props: { id: 'sony', name: 'Sony XM5', price: 251, score: 8.4, pros: ['Great ANC', 'Light', 'extra'], cons: ['Case bulky'], badge: 'TOP', ...over },
});

beforeEach(() => { forget('bar'); forget('card'); });

describe('BarChart', () => {
  it('values on the bars, text ≥ 24 px, ≤ 6 bars', () => {
    const s = bars([251, 300, 200]); s.props.labels = ['a', 'b', 'c', 'd', 'e', 'f', 'g']; s.props.values = [1, 2, 3, 4, 5, 6, 7];
    const r = rec(); tileRenderers.BarChart.draw(r.ctx, s, 0); tileRenderers.BarChart.draw(r.ctx, s, 2000);
    expect(r.texts.filter((t) => /\$$/.test(t.text))).toHaveLength(12); // 6 bars × 2 frames
    expect(r.texts.some((t) => t.text === 'g')).toBe(false);
    expect(Math.min(...r.texts.map((t) => t.px))).toBeGreaterThanOrEqual(24);
  });

  it('value change (Mute) — tween: halfway the bar is between old and new, then new; the order shifts smoothly', () => {
    const wOf = (now: number, v: number[]) => {
      const r = rec(); tileRenderers.BarChart.draw(r.ctx, bars(v), now);
      return { r, sony: r.texts.find((t) => t.text.startsWith('Sony') && t.px >= 24 && t.text === 'Sony')!.y };
    };
    wOf(0, [100, 50, 25]); wOf(1000, [100, 50, 25]);
    const before = wOf(2000, [100, 50, 25]);
    wOf(2100, [10, 50, 25]); // moment of change: the tween starts
    const mid = wOf(2250, [10, 50, 25]);
    const after = wOf(2600, [10, 50, 25]);
    const val = (x: ReturnType<typeof wOf>) => Number(x.r.texts.find((t) => t.text.endsWith('$') && Number(t.text.slice(0, -1)) <= 100 && t.y === x.sony)!.text.slice(0, -1));
    expect(val(before)).toBe(100);
    expect(val(mid)).toBeLessThan(100); expect(val(mid)).toBeGreaterThan(10);
    expect(val(after)).toBe(10);
    expect(before.sony).toBeLessThan(mid.sony); // Sony moves down the ranking
    expect(mid.sony).toBeLessThan(after.sony);
  });
});

describe('ComparisonCard', () => {
  it('price ≥ 72 px, ≤ 2 pros/cons, badge, score', () => {
    const r = rec(); tileRenderers.ComparisonCard.draw(r.ctx, card(), 0); tileRenderers.ComparisonCard.draw(r.ctx, card(), 2000);
    const t = r.texts.map((x) => x.text);
    expect(r.texts.find((x) => x.text === '$251')?.px).toBeGreaterThanOrEqual(72);
    expect(t).toContain('+ Great ANC'); expect(t).toContain('+ Light'); expect(t.some((x) => x.includes('extra'))).toBe(false);
    expect(t).toContain('− Case bulky'); expect(t).toContain('TOP'); expect(t).toContain('8.4');
    expect(r.arcs.at(-1)).toBeCloseTo(-Math.PI / 2 + 2 * Math.PI * 0.84, 5); // 0–10 scale, §5.5
    expect(Math.min(...r.texts.map((x) => x.px))).toBeGreaterThanOrEqual(24);
  });

  it('does not crash without price/score or with an unknown currency', () => {
    const r = rec();
    tileRenderers.ComparisonCard.draw(r.ctx, card({ price: undefined, score: undefined, badge: undefined }), 2000);
    tileRenderers.ComparisonCard.draw(r.ctx, card({ currency: 'ZZZZ' }), 2000);
    expect(r.texts.some((x) => x.text === '251 ZZZZ')).toBe(true);
  });
});
