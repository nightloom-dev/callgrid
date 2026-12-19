import { beforeEach, describe, expect, it } from 'vitest';
import type { TileSpec } from '../../src/contracts/tiles.ts';
import { forget, startExit, tween, enterProgress } from '../../src/modules/tiles/anim.ts';
import { tileRenderers } from '../../src/modules/tiles/index.ts';

// Запись вызовов вместо настоящего canvas: проверяем, что и каким кеглем рисуется.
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
  it('Tool и Switchboard: весь текст ≥ 24 px, главные числа ≥ 72 px', () => {
    for (const [r, s, big] of [[tileRenderers.Tool, tool(), '$0.0012'], [tileRenderers.MonidSwitchboard, board(), '$0.0049']] as const) {
      const { ctx, texts } = recorder();
      (r.draw as (c: CanvasRenderingContext2D, s: TileSpec, n: number) => void)(ctx, s, 10_000);
      (r.draw as (c: CanvasRenderingContext2D, s: TileSpec, n: number) => void)(ctx, s, 11_000);
      expect(Math.min(...texts.map((t) => t.px))).toBeGreaterThanOrEqual(24);
      expect(texts.find((t) => t.text === big)?.px).toBeGreaterThanOrEqual(72);
    }
  });

  it('вход: рамка и заголовок печатаются 500 мс, потом полный кадр (снимок списка операций)', () => {
    const at = (now: number) => { const r = recorder(); tileRenderers.Tool.draw(r.ctx, tool(), now); return r; };
    const first = at(1000), mid = at(1250), done = at(1500);
    expect(first.texts.map((t) => t.text)).not.toContain('apify/instagram');
    expect(mid.texts.map((t) => t.text).some((t) => t.length > 0 && t.length < 'apify/instagram'.length)).toBe(true);
    expect(done.texts.map((t) => t.text)).toContain('apify/instagram');
    expect(done.ops.filter((o) => o.startsWith('text:')).join('|')).toMatchInlineSnapshot(
      `"text:apify/instagram|text:Instagram scrape|text:$0.0012|text:p50 840 ms|text:running"`);
  });

  it('выход: 👋 600 мс, затем прозрачно', () => {
    const r0 = recorder(); tileRenderers.Tool.draw(r0.ctx, tool(), 0);
    startExit('tool:a', 1000);
    const mid = recorder(); tileRenderers.Tool.draw(mid.ctx, tool(), 1300);
    expect(mid.texts.map((t) => t.text)).toEqual(['👋']);
    expect(mid.texts[0]!.alpha).toBeGreaterThan(0);
    const end = recorder(); tileRenderers.Tool.draw(end.ctx, tool(), 1600);
    expect(end.texts[0]!.alpha).toBe(0);
  });

  it('partial — скелетон без текста тела; пульс меняет прозрачность', () => {
    const a = recorder(); tileRenderers.Tool.draw(a.ctx, tool({}, true), 5000); // старт входа
    const b = recorder(); tileRenderers.Tool.draw(b.ctx, tool({}, true), 6000);
    const c = recorder(); tileRenderers.Tool.draw(c.ctx, tool({}, true), 6400);
    expect(b.alphas).not.toEqual(c.alphas);
    expect(b.texts.map((t) => t.text)).not.toContain('Instagram scrape');
    expect(b.ops.some((o) => o.startsWith('roundRect'))).toBe(true);
  });

  it('твин числа: 300 мс ease-out, первое значение без анимации', () => {
    expect(tween('k\0n', 10, 0)).toBe(10);
    expect(tween('k\0n', 20, 100)).toBe(10);
    const mid = tween('k\0n', 20, 250);
    expect(mid).toBeGreaterThan(15); // ease-out: за половину времени >50%
    expect(tween('k\0n', 20, 400)).toBe(20);
    forget('k');
  });

  it('вход: прогресс считается от первого кадра ключа', () => {
    expect(enterProgress('z', 100)).toBe(0);
    expect(enterProgress('z', 350)).toBe(0.5);
    expect(enterProgress('z', 9999)).toBe(1);
    forget('z');
  });

  it('длинный текст сжимается до 24 px и режется с «…»', () => {
    const { ctx, texts } = recorder();
    tileRenderers.Tool.draw(ctx, tool({ capability: 'x'.repeat(200) }), 0);
    tileRenderers.Tool.draw(ctx, tool({ capability: 'x'.repeat(200) }), 900);
    expect(texts.some((x) => x.text.endsWith('…') && x.px === 24)).toBe(true);
  });
});
