import { describe, expect, it } from 'vitest';
import type { TileSpec } from '../../src/contracts/tiles.ts';
import { forget } from '../../src/modules/tiles/anim.ts';
import { tileRenderers } from '../../src/modules/tiles/index.ts';

function rec() {
  const texts: { text: string; px: number; x: number }[] = [];
  const ops: string[] = [];
  const st: Record<string, unknown> = { font: '', globalAlpha: 1 };
  const ctx = new Proxy(st, {
    get: (t, k: string) => {
      if (k in t) return t[k];
      if (k === 'measureText') return (s: string) => ({ width: s.length * parseInt(String(t.font).split(' ')[1]!) * 0.55 });
      if (k === 'fillText') return (text: string, x: number) => { texts.push({ text, px: parseInt(String(t.font).split(' ')[1]!), x }); };
      return (...a: unknown[]) => { ops.push(`${k}:${a.map((v) => (typeof v === 'number' ? Math.round(v) : '')).join(',')}`); };
    },
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts, ops };
}
const base = { partial: false, displayName: 'x', role: 'view' as const, order: 1 };
const map = (pins: TileSpec<'MapView'>['props']['pins'], route = true): TileSpec<'MapView'> =>
  ({ ...base, key: 'm', kind: 'MapView', props: { title: 'Lisbon', pins, route } });
const it5 = (n: number): TileSpec<'Itinerary'> => ({ ...base, key: 'i', kind: 'Itinerary',
  props: { title: 'Plan', steps: Array.from({ length: n }, (_, i) => ({ time: `Day ${i + 1}`, title: `Step ${i + 1}`, detail: i ? undefined : 'Alfama' })) } });
const pins = [{ name: 'Belém', lat: 38.69, lng: -9.21 }, { name: 'Alfama', lat: 38.71, lng: -9.13, tag: 'food' }, { name: 'Bairro', lat: 38.712, lng: -9.145 }];

describe('MapView / Itinerary', () => {
  it('MapView: подписи ≥24 px, маршрут рисуется, пины-круги по числу пинов', () => {
    forget('m');
    const a = rec(); tileRenderers.MapView.draw(a.ctx, map(pins), 0);
    const r = rec(); tileRenderers.MapView.draw(r.ctx, map(pins), 2000);
    expect(r.texts.map((t) => t.text)).toEqual(expect.arrayContaining(['Lisbon', 'Belém', 'Alfama · food']));
    expect(Math.min(...r.texts.map((t) => t.px))).toBeGreaterThanOrEqual(24);
    expect(r.ops.filter((o) => o.startsWith('arc:')).length).toBe(pins.length * 2);
    expect(r.ops.filter((o) => o.startsWith('lineTo:')).length).toBeGreaterThanOrEqual(pins.length - 1);
    const noRoute = rec(); tileRenderers.MapView.draw(noRoute.ctx, map(pins, false), 2000);
    expect(noRoute.ops.length).toBeLessThan(r.ops.length);
  });

  it('MapView: пустой список и один пин не падают', () => {
    forget('m');
    tileRenderers.MapView.draw(rec().ctx, map([]), 2000);
    tileRenderers.MapView.draw(rec().ctx, map(pins.slice(0, 1)), 2000);
  });

  it('MapView: смена пинов — плавный сдвиг (не прыжок)', () => {
    forget('m');
    tileRenderers.MapView.draw(rec().ctx, map(pins), 0);
    tileRenderers.MapView.draw(rec().ctx, map(pins), 2000);
    const swapped = pins.map((p, i) => ({ ...p, lat: p.lat + i * 0.05 }));
    const before = rec(); tileRenderers.MapView.draw(before.ctx, map(swapped), 2000);
    const later = rec(); tileRenderers.MapView.draw(later.ctx, map(swapped), 2400);
    expect(before.ops.join()).not.toBe(later.ops.join());
  });

  it('Itinerary: ≤5 шагов, текст ≥24 px, detail в строке', () => {
    forget('i');
    tileRenderers.Itinerary.draw(rec().ctx, it5(8), 0);
    const r = rec(); tileRenderers.Itinerary.draw(r.ctx, it5(8), 2000);
    const t = r.texts.map((x) => x.text);
    expect(t.filter((x) => x.startsWith('Day '))).toHaveLength(5);
    expect(t).toContain('Step 1 · Alfama');
    expect(t).not.toContain('Day 6');
    expect(Math.min(...r.texts.map((x) => x.px))).toBeGreaterThanOrEqual(24);
  });
});
