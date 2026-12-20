import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TileSpec } from '../../src/contracts/tiles.ts';
import { forget } from '../../src/modules/tiles/anim.ts';
import { tileRenderers } from '../../src/modules/tiles/index.ts';

function rec() {
  const texts: { text: string; px: number; x: number; y: number; align: string; w: number }[] = [];
  const ops: string[] = [];
  const st: Record<string, unknown> = { font: '', globalAlpha: 1 };
  const ctx = new Proxy(st, {
    get: (t, k: string) => {
      if (k in t) return t[k];
      if (k === 'measureText') return (s: string) => ({ width: s.length * parseInt(String(t.font).split(' ')[1]!) * 0.55 });
      if (k === 'fillText') return (text: string, x: number, y: number) => { texts.push({ text, px: parseInt(String(t.font).split(' ')[1]!), x, y, align: String(t.textAlign), w: text.length * parseInt(String(t.font).split(' ')[1]!) * 0.55 }); };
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
  it('MapView: labels ≥24 px, the route is drawn, one circle per pin', () => {
    forget('m');
    const a = rec(); tileRenderers.MapView.draw(a.ctx, map(pins), 0);
    const r = rec(); tileRenderers.MapView.draw(r.ctx, map(pins), 2000);
    expect(r.texts.map((t) => t.text)).toEqual(expect.arrayContaining(['Lisbon', 'Belém']));
    expect(Math.min(...r.texts.map((t) => t.px))).toBeGreaterThanOrEqual(24);
    expect(r.ops.filter((o) => o.startsWith('arc:')).length).toBe(pins.length * 2);
    const dash = r.ops.lastIndexOf('setLineDash:', r.ops.lastIndexOf('setLineDash:') - 1); // route dash (followed by a reset to [])
    expect(dash).toBeGreaterThan(-1);
    expect(r.ops.slice(dash, r.ops.indexOf('stroke:', dash)).filter((o) => o.startsWith('lineTo:'))).toHaveLength(pins.length - 1);
    const noRoute = rec(); tileRenderers.MapView.draw(noRoute.ctx, map(pins, false), 2000);
    expect(noRoute.ops.length).toBeLessThan(r.ops.length);
  });

  it('MapView: an empty list and a single pin do not crash', () => {
    forget('m');
    const e = rec(); tileRenderers.MapView.draw(e.ctx, map([]), 2000);
    forget('m');
    const one = rec(); tileRenderers.MapView.draw(one.ctx, map(pins.slice(0, 1)), 2000);
    for (const o of [...e.ops, ...one.ops]) expect(o).not.toMatch(/NaN|Infinity/);
    const arcs = one.ops.filter((o) => o.startsWith('arc:')).map((o) => o.split(':')[1]!.split(',').map(Number));
    expect(arcs).toHaveLength(2);
    expect(arcs[0]!.slice(0, 2)).toEqual([320, 180]); // body centre
  });

  it('MapView: scenario-b pin labels do not overlap', () => {
    const maps = readFileSync('src/contracts/fixtures/scenario-b.jsonl', 'utf8').split('\n').filter(Boolean)
      .map((l) => JSON.parse(l).msg?.tile).filter((t) => t?.kind === 'MapView' && t.props.pins.length > 1);
    expect(maps.length).toBeGreaterThan(1);
    for (const t of maps) {
      forget(t.key);
      const r = rec(); tileRenderers.MapView.draw(r.ctx, t, 0); forget(t.key);
      const r2 = rec(); tileRenderers.MapView.draw(r2.ctx, t, 5000);
      const rects = r2.texts.filter((x) => x.px === 24 && t.props.pins.some((p: { name: string }) => x.text.startsWith(p.name)))
        .map((x) => ({ x0: x.align === 'left' ? x.x : x.align === 'right' ? x.x - x.w : x.x - x.w / 2, y0: x.y - 24, w: x.w }));
      expect(rects.length).toBeGreaterThan(0);
      rects.forEach((a, i) => rects.slice(i + 1).forEach((c) => {
        expect(a.x0 < c.x0 + c.w && c.x0 < a.x0 + a.w && a.y0 < c.y0 + 30 && c.y0 < a.y0 + 30).toBe(false);
      }));
    }
  });

  it('MapView: changing pins — a smooth shift (not a jump)', () => {
    forget('m');
    tileRenderers.MapView.draw(rec().ctx, map(pins), 0);
    tileRenderers.MapView.draw(rec().ctx, map(pins), 2000);
    const swapped = pins.map((p, i) => ({ ...p, lat: p.lat + i * 0.05 }));
    const before = rec(); tileRenderers.MapView.draw(before.ctx, map(swapped), 2000);
    const later = rec(); tileRenderers.MapView.draw(later.ctx, map(swapped), 2400);
    expect(before.ops.join()).not.toBe(later.ops.join());
  });

  it('Itinerary: the time "Day 1 PM" is not clipped', () => {
    forget('i');
    const spec: TileSpec<'Itinerary'> = { ...base, key: 'i', kind: 'Itinerary',
      props: { title: 'Plan', steps: [{ time: 'Day 1', title: 'Alfama' }, { time: 'Day 1 PM', title: 'Time Out Market' }] } };
    tileRenderers.Itinerary.draw(rec().ctx, spec, 0);
    const r = rec(); tileRenderers.Itinerary.draw(r.ctx, spec, 2000);
    expect(r.texts.map((x) => x.text)).toEqual(expect.arrayContaining(['Day 1', 'Day 1 PM']));
  });

  it('Itinerary: ≤5 steps, text ≥24 px, detail on the line', () => {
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
