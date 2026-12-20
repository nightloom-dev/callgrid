import { beforeEach, describe, expect, it } from 'vitest';
import type { TileSpec } from '../../src/contracts/tiles.ts';
import { forget, startExit } from '../../src/modules/tiles/anim.ts';
import { tileRenderers } from '../../src/modules/tiles/index.ts';

// ADR-0006: draw === false for a static frame, true while an entry/exit/tween/spinner/skeleton is running.
const ctx = new Proxy({ font: '', globalAlpha: 1 } as Record<string, unknown>, {
  get: (t, k: string) => (k in t ? t[k] : k === 'measureText' ? (s: string) => ({ width: s.length * 10 }) : () => {}),
  set: (t, k: string, v) => { t[k] = v; return true; },
}) as unknown as CanvasRenderingContext2D;

const base = { partial: false, displayName: 'x', role: 'view' as const, order: 1 };
const bar = (v: number, partial = false): TileSpec<'BarChart'> => ({ ...base, key: 'k', kind: 'BarChart', partial,
  props: { title: 'P', labels: ['a', 'b'], values: [v, 2], unit: '$' } });
const tool = (state: 'running' | 'done'): TileSpec<'Tool'> => ({ ...base, key: 'k', kind: 'Tool',
  props: { name: 't', capability: 'c', state, priceUsd: 0.01 } as TileSpec<'Tool'>['props'] });

beforeEach(() => forget('k'));

describe('draw returns "animation in progress"', () => {
  it('entry → true, after entry and tweens — false', () => {
    const r = tileRenderers.BarChart;
    expect(r.draw(ctx, bar(1), 0)).toBe(true);
    expect(r.draw(ctx, bar(1), 499)).toBe(true);
    expect(r.draw(ctx, bar(1), 1000)).toBe(false);
  });
  it('tween: new value → true until the end of 300 ms, then false', () => {
    const r = tileRenderers.BarChart;
    r.draw(ctx, bar(1), 0); r.draw(ctx, bar(1), 1000);
    expect(r.draw(ctx, bar(5), 1100)).toBe(true);
    expect(r.draw(ctx, bar(5), 1399)).toBe(true);
    expect(r.draw(ctx, bar(5), 1500)).toBe(false);
  });
  it('skeleton (partial) — always true', () => {
    const r = tileRenderers.BarChart;
    r.draw(ctx, bar(1, true), 0);
    expect(r.draw(ctx, bar(1, true), 5000)).toBe(true);
  });
  it('Tool spinner: running → true, done → false', () => {
    const r = tileRenderers.Tool;
    r.draw(ctx, tool('running'), 0);
    expect(r.draw(ctx, tool('running'), 5000)).toBe(true);
    expect(r.draw(ctx, tool('done'), 6000)).toBe(false);
  });
  it('exit → true', () => {
    const r = tileRenderers.BarChart;
    r.draw(ctx, bar(1), 0); r.draw(ctx, bar(1), 1000);
    startExit('k', 2000);
    expect(r.draw(ctx, bar(1), 2100)).toBe(true);
  });
});
