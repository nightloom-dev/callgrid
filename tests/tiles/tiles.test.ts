import { beforeEach, describe, expect, it } from 'vitest';
import type { TileSpec } from '../../src/contracts/tiles.ts';
import { forget, startExit, tween, enterProgress } from '../../src/modules/tiles/anim.ts';
import { tileRenderers } from '../../src/modules/tiles/index.ts';

// Recording calls instead of a real canvas: we check what is drawn and at what font size.
function recorder() {
  const ops: string[] = [];
  const texts: { text: string; px: number; alpha: number }[] = [];
  const alphas: number[] = [];
  const st: Record<string, unknown> = { font: '', globalAlpha: 1 };
  const ctx = new Proxy(st, {
    get: (t, k: string) => {
      if (k in t) return t[k];
      if (k === 'measureText') return (s: string) => ({ width: s.length * parseInt(String(t.font).split(' ')[1]!) * 0.55 });
      if (k === 'fillText') return (text: string) => { texts.push({ text, px: parseInt(String(t.font).split(' ')[1]!), alpha: Number(t.globalAlpha) }); ops.push(`text:${text}`); };
      return (...a: unknown[]) => { ops.push(`${k}(${a.map((x) => (typeof x === 'number' ? Math.round(x) : String(x))).join(',')})`); };
    },
    set: (t, k: string, v) => { t[k] = v; if (k === 'globalAlpha') alphas.push(Number(v)); return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, ops, texts, alphas };
}

const tool = (over: Partial<TileSpec<'Tool'>['props']> = {}, partial = false): TileSpec<'Tool'> => ({
  key: 'tool:a', kind: 'Tool', partial, displayName: 'Tool a', role: 'tool', order: 8,
  props: { name: 'apify/instagram', capability: 'Instagram scrape', priceUsd: 0.0012, p50Ms: 840, state: 'running', ...over },
});
const board = (spent = 0.0049): TileSpec<'MonidSwitchboard'> => ({
  key: 'sb', kind: 'MonidSwitchboard', partial: false, displayName: 'Switchboard', role: 'operator', order: 0,
  props: {
    mode: '$0-only', capUsd: 0.05, spentUsd: spent, llmTokensLastAction: 0, status: 'ready', ticker: ['a = Bar(x)', 'root = Stack([a])'],
    rows: [1, 2, 3, 4, 5].map((i) => ({ tool: `tool-${i}`, capability: 'c', state: 'done' as const, priceUsd: 0.001, ms: 100 * i })),
  },
});

beforeEach(() => { forget('tool:a'); forget('sb'); });

describe('tiles', () => {
  it('Tool and Switchboard: all text ≥ 24 px, main numbers ≥ 72 px', () => {
    for (const [r, s, big] of [[tileRenderers.Tool, tool(), '$0.0012'], [tileRenderers.MonidSwitchboard, board(), '$0.0049']] as const) {
      const { ctx, texts } = recorder();
      (r.draw as (c: CanvasRenderingContext2D, s: TileSpec, n: number) => void)(ctx, s, 10_000);
      (r.draw as (c: CanvasRenderingContext2D, s: TileSpec, n: number) => void)(ctx, s, 11_000);
      expect(Math.min(...texts.map((t) => t.px))).toBeGreaterThanOrEqual(24);
      expect(texts.find((t) => t.text === big)?.px).toBeGreaterThanOrEqual(72);
    }
  });

  it('entry: border and title type out for 500 ms, then the full frame (snapshot of the op list)', () => {
    const at = (now: number) => { const r = recorder(); tileRenderers.Tool.draw(r.ctx, tool(), now); return r; };
    const first = at(1000), mid = at(1250), done = at(1500);
    expect(first.texts.map((t) => t.text)).not.toContain('apify/instagram');
    expect(mid.texts.map((t) => t.text).some((t) => t.length > 0 && t.length < 'apify/instagram'.length)).toBe(true);
    expect(done.texts.map((t) => t.text)).toContain('apify/instagram');
    expect(done.ops.filter((o) => o.startsWith('text:')).join('|')).toMatchInlineSnapshot(
      `"text:apify/instagram|text:Instagram scrape|text:$0.0012|text:p50 840 ms|text:running"`);
  });

  it('exit: 👋 600 ms, then transparent', () => {
    const r0 = recorder(); tileRenderers.Tool.draw(r0.ctx, tool(), 0);
    startExit('tool:a', 1000);
    const mid = recorder(); tileRenderers.Tool.draw(mid.ctx, tool(), 1300);
    expect(mid.texts.map((t) => t.text)).toEqual(['👋']);
    expect(mid.texts[0]!.alpha).toBeGreaterThan(0);
    const end = recorder(); tileRenderers.Tool.draw(end.ctx, tool(), 1600);
    expect(end.texts[0]!.alpha).toBe(0);
  });

  it('partial — skeleton without body text; the pulse changes opacity', () => {
    const a = recorder(); tileRenderers.Tool.draw(a.ctx, tool({}, true), 5000); // entry start
    const b = recorder(); tileRenderers.Tool.draw(b.ctx, tool({}, true), 6000);
    const c = recorder(); tileRenderers.Tool.draw(c.ctx, tool({}, true), 6400);
    expect(b.alphas).not.toEqual(c.alphas);
    expect(b.texts.map((t) => t.text)).not.toContain('Instagram scrape');
    expect(b.ops.some((o) => o.startsWith('roundRect'))).toBe(true);
  });

  it('number tween: 300 ms ease-out, first value not animated', () => {
    expect(tween('k\0n', 10, 0)).toBe(10);
    expect(tween('k\0n', 20, 100)).toBe(10);
    const mid = tween('k\0n', 20, 250);
    expect(mid).toBeGreaterThan(15); // ease-out: >50% in half the time
    expect(tween('k\0n', 20, 400)).toBe(20);
    forget('k');
  });

  it('entry: progress counts from the first frame of the key', () => {
    expect(enterProgress('z', 100)).toBe(0);
    expect(enterProgress('z', 350)).toBe(0.5);
    expect(enterProgress('z', 9999)).toBe(1);
    forget('z');
  });

  it('long text shrinks to 24 px and is truncated with "…"', () => {
    const { ctx, texts } = recorder();
    tileRenderers.Tool.draw(ctx, tool({ capability: 'x'.repeat(200) }), 0);
    tileRenderers.Tool.draw(ctx, tool({ capability: 'x'.repeat(200) }), 900);
    expect(texts.some((x) => x.text.endsWith('…') && x.px === 24)).toBe(true);
  });
});

describe('U7b: FilterToggle, VerdictBanner, Radar', () => {
  const toggle = (on: boolean, speaking: boolean): TileSpec<'FilterToggle'> => ({
    key: 'ft', kind: 'FilterToggle', partial: false, displayName: 'Reddit', role: 'view', order: 3,
    props: { label: 'Reddit', on, source: 'reddit', speech: 'The headband cracks', speaking },
  });
  const waveH = (r: ReturnType<typeof recorder>): number[] =>
    r.ops.filter((o) => o.startsWith('roundRect(') && o.endsWith(',3)')).map((o) => Number(o.split(',')[3]));
  const draw = (s: TileSpec, now: number) => { const r = recorder(); (tileRenderers[s.kind as 'FilterToggle'].draw as (c: CanvasRenderingContext2D, s: TileSpec, n: number) => void)(r.ctx, s, now); return r; };
  beforeEach(() => { forget('ft'); forget('vb'); forget('rd'); });

  it('FilterToggle: ON shows ON, a subtitle and a live wave; Mute → OFF and the wave flattens', () => {
    draw(toggle(true, true), 0);
    const live = draw(toggle(true, true), 1000);
    expect(live.texts.map((t) => t.text)).toEqual(expect.arrayContaining(['Reddit', 'ON', 'reddit', 'The headband cracks']));
    expect(Math.max(...waveH(live))).toBeGreaterThan(20);
    draw(toggle(false, true), 1100);
    const muted = draw(toggle(false, true), 2000);
    expect(muted.texts.map((t) => t.text)).toContain('OFF');
    expect(Math.max(...waveH(muted))).toBeLessThanOrEqual(4.5);
    expect(Math.min(...[...live.texts, ...muted.texts].map((t) => t.px))).toBeGreaterThanOrEqual(24);
  });

  it('VerdictBanner: number ≥ 72 px, title and caption in place', () => {
    const s: TileSpec<'VerdictBanner'> = { key: 'vb', kind: 'VerdictBanner', partial: false, displayName: 'Verdict', role: 'view', order: 5,
      props: { headline: 'Sony XM5 wins', value: '$251', caption: 'best value' } };
    draw(s, 0);
    const r = draw(s, 1000);
    expect(r.texts.find((t) => t.text === '$251')?.px).toBeGreaterThanOrEqual(72);
    expect(r.texts.map((t) => t.text)).toEqual(expect.arrayContaining(['Sony XM5 wins', 'best value']));
  });

  it('Radar: axes labelled ≥ 24 px, series morph to new values', () => {
    const radar = (v: number): TileSpec<'Radar'> => ({ key: 'rd', kind: 'Radar', partial: false, displayName: 'Radar', role: 'view', order: 4,
      props: { title: 'Opinions', axes: ['Comfort', 'Sound', 'Price'], series: [{ name: 'Sony', values: [v, 5, 5] }, { name: 'Bose', values: [5, 5, 5] }] } });
    draw(radar(5), 0);
    const a = draw(radar(5), 1000);
    expect(a.texts.map((t) => t.text)).toEqual(expect.arrayContaining(['Comfort', 'Sound', 'Price', 'Sony', 'Bose']));
    expect(Math.min(...a.texts.map((t) => t.px))).toBeGreaterThanOrEqual(24);
    const mid = draw(radar(1), 1100) && draw(radar(1), 1200).ops.join('|'), end = draw(radar(1), 2000).ops.join('|');
    expect(mid).not.toEqual(a.ops.join('|'));
    expect(mid).not.toEqual(end);
  });
  it('Radar: >6 axes are cut to 6, max is computed over the 3 visible series only', () => {
    const mk = (big: number): TileSpec<'Radar'> => ({ key: 'rd2', kind: 'Radar', partial: false, displayName: 'Radar', role: 'view', order: 4,
      props: { title: 'R', axes: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'], series: [
        { name: 's1', values: [1, 1, 1, 1, 1, 1, 1, 1] }, { name: 's2', values: [1, 1, 1, 1, 1, 1, 1, 1] },
        { name: 's3', values: [1, 1, 1, 1, 1, 1, 1, 1] }, { name: 's4', values: [big, big, big, big, big, big, big, big] }] } });
    const r = draw(mk(100), 0);
    const labels = r.texts.map((x) => x.text);
    expect(labels).toEqual(expect.arrayContaining(['A6']));
    expect(labels).not.toContain('A7');
    // the hidden 4th series does not affect the scale
    expect(draw(mk(100), 1000).ops.join('|')).toEqual(draw(mk(1), 1000).ops.join('|'));
  });
});
