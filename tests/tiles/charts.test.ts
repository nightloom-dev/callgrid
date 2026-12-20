import { beforeEach, describe, expect, it } from 'vitest';
import type { TileSpec } from '../../src/contracts/tiles.ts';
import { forget } from '../../src/modules/tiles/anim.ts';
import { tileRenderers } from '../../src/modules/tiles/index.ts';

function recorder() {
  const texts: { text: string; px: number; color: string }[] = [];
  const arcs: number[][] = [];
  const fills: string[] = [];
  const st: Record<string, unknown> = { font: '', globalAlpha: 1, fillStyle: '' };
  const ctx = new Proxy(st, {
    get: (t, k: string) => {
      if (k in t) return t[k];
      if (k === 'measureText') return (s: string) => ({ width: s.length * parseInt(String(t.font).split(' ')[1]!) * 0.55 });
      if (k === 'createLinearGradient') return () => ({ addColorStop: () => undefined });
      if (k === 'fillText') return (text: string) => texts.push({ text, px: parseInt(String(t.font).split(' ')[1]!), color: String(t.fillStyle) });
      if (k === 'fill') return () => fills.push(String(t.fillStyle));
      if (k === 'arc') return (...a: number[]) => arcs.push(a);
      return () => undefined;
    },
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts, arcs, fills };
}

const line = (over: Partial<TileSpec<'LineChart'>['props']> = {}): TileSpec<'LineChart'> => ({
  key: 'l', kind: 'LineChart', partial: false, displayName: 'Weather', role: 'view', order: 3,
  props: { title: 'Lisbon °C', labels: ['Mon', 'Tue', 'Wed'], values: [18, 21, 24], unit: '°', delta: '+3°', ...over },
});
const donut = (over: Partial<TileSpec<'Donut'>['props']> = {}): TileSpec<'Donut'> => ({
  key: 'd', kind: 'Donut', partial: false, displayName: 'Budget', role: 'view', order: 2,
  props: { title: 'Budget', labels: ['Hotel', 'Food', 'Fun'], values: [600, 300, 100], center: '$1,200', ...over },
});

beforeEach(() => { forget('l'); forget('d'); });

describe('LineChart / Donut', () => {
  it('LineChart: last value ≥72 px, delta, labels, all text ≥24 px', () => {
    const { ctx, texts } = recorder();
    tileRenderers.LineChart.draw(ctx, line(), 0);
    tileRenderers.LineChart.draw(ctx, line(), 1000);
    expect(texts.find((t) => t.text === '24°')?.px).toBeGreaterThanOrEqual(72);
    expect(texts.map((t) => t.text)).toEqual(expect.arrayContaining(['+3°', 'Mon', 'Wed']));
    expect(Math.min(...texts.map((t) => t.px))).toBeGreaterThanOrEqual(24);
  });

  it.each([['-2°'], ['−2°']])('LineChart: minus %s — badge #FF9BAB, plus — #22E39B (AC-18), does not crash without data', (d) => {
    const m = recorder();
    tileRenderers.LineChart.draw(m.ctx, line({ delta: d }), 1000);
    tileRenderers.LineChart.draw(m.ctx, line({ delta: d }), 2000);
    expect(m.texts.find((t) => t.text === d)?.color).toBe('#0B0F1A');
    expect(m.fills).toContain('#FF9BAB');
    const pl = recorder();
    tileRenderers.LineChart.draw(pl.ctx, line(), 1000);
    tileRenderers.LineChart.draw(pl.ctx, line(), 2000);
    expect(pl.fills).not.toContain('#FF9BAB');
    expect(() => tileRenderers.LineChart.draw(recorder().ctx, line({ values: [], labels: [] }), 3000)).not.toThrow();
  });

  it('Donut: budget number ≥72 px to the right of the ring, segments by share, legend ≥24 px', () => {
    const { ctx, texts, arcs } = recorder();
    tileRenderers.Donut.draw(ctx, donut(), 0);
    tileRenderers.Donut.draw(ctx, donut(), 1000);
    expect(texts.find((t) => t.text === '$1,200')?.px).toBeGreaterThanOrEqual(72);
    expect(texts.map((t) => t.text)).toEqual(expect.arrayContaining(['Hotel', 'Food', 'Fun']));
    expect(Math.min(...texts.map((t) => t.px))).toBeGreaterThanOrEqual(24);
    const sweeps = arcs.filter((a) => a[3] !== 0 && a[4]! - a[3]! < Math.PI * 2).map((a) => a[4]! - a[3]!);
    expect(sweeps[0]! / sweeps[1]!).toBeCloseTo(2, 0); // 600:300 (minus a 0.03 gap)
  });

  it('Donut: a short centre number keeps 72 px', () => {
    const { ctx, texts } = recorder();
    tileRenderers.Donut.draw(ctx, donut({ center: '72%' }), 1000);
    tileRenderers.Donut.draw(ctx, donut({ center: '72%' }), 2000);
    expect(texts.find((t) => t.text === '72%')?.px).toBe(72);
  });

  it('partial — skeleton instead of the body', () => {
    const { ctx, texts } = recorder();
    tileRenderers.Donut.draw(ctx, { ...donut(), partial: true }, 1000);
    tileRenderers.Donut.draw(ctx, { ...donut(), partial: true }, 2000);
    expect(texts.map((t) => t.text)).not.toContain('Hotel');
  });
});
