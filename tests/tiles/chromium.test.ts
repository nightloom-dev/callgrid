// Switchboard на реальных данных фикстур: измерение текста — в настоящем Chromium + Inter из assets/fonts.
// Если Chromium не установлен (CI ставит его только для e2e), тест пропускается.
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import type { Browser } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TileSpec } from '../../src/contracts/tiles.ts';

const lastBoard = (name: string): TileSpec<'MonidSwitchboard'> => {
  const specs = readFileSync(new URL(`../../src/contracts/fixtures/${name}`, import.meta.url), 'utf8').split('\n').filter(Boolean)
    .map((l) => JSON.parse(l).msg).filter((m) => m.t === 'tile.upsert' && m.tile.kind === 'MonidSwitchboard').map((m) => m.tile);
  return specs.at(-1);
};
const woff = (n: string): string => readFileSync(new URL(`../../assets/fonts/inter-${n}-normal.woff2`, import.meta.url)).toString('base64');

let browser: Browser | undefined;
let bundle = '';
beforeAll(async () => {
  try { browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); } catch { return; }
  bundle = (await build({
    entryPoints: [new URL('../../src/modules/tiles/index.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'Tiles', platform: 'browser',
  })).outputFiles[0]!.text;
}, 30_000);
afterAll(async () => { await browser?.close(); });

async function render(spec: TileSpec<'MonidSwitchboard'>): Promise<{ text: string; font: string }[]> {
  const page = await browser!.newPage();
  await page.setContent('<canvas id="c" width="640" height="360"></canvas>');
  await page.addScriptTag({ content: bundle });
  const out = await page.evaluate(async ({ spec, fonts }) => {
    for (const [w, s, b64] of fonts) {
      const f = new FontFace('Inter', `url(data:font/woff2;base64,${b64})`, { weight: w });
      document.fonts.add(await f.load());
      void s;
    }
    const ctx = (document.getElementById('c') as HTMLCanvasElement).getContext('2d')!;
    const rec: { text: string; font: string }[] = [];
    const orig = ctx.fillText.bind(ctx);
    ctx.fillText = (t: string, x: number, y: number) => { rec.push({ text: t, font: ctx.font }); orig(t, x, y); };
    const T = (window as unknown as { Tiles: typeof import('../../src/modules/tiles/index.ts') }).Tiles;
    T.tileRenderers.MonidSwitchboard.draw(ctx, spec, 0);
    T.tileRenderers.MonidSwitchboard.draw(ctx, spec, 5000); // после входа
    rec.length = 0;
    T.tileRenderers.MonidSwitchboard.draw(ctx, spec, 6000);
    return rec;
  }, { spec, fonts: [['400', 'latin', woff('latin-400')], ['700', 'latin', woff('latin-700')]] as [string, string, string][] });
  await page.close();
  return out;
}

describe('Switchboard в Chromium на фикстурах', () => {
  for (const name of ['scenario-a.jsonl', 'scenario-b.jsonl']) {
    it(`${name}: значения не обрезаны, все строки видны, итог сходится, тикер моноширинный`, async (ctx) => {
      if (!browser) return ctx.skip();
      const spec = lastBoard(name);
      const texts = await render(spec);
      const t = texts.map((x) => x.text);
      expect(t.filter((x) => /^[\d$+][^ ]*…$/.test(x))).toEqual([]);
      expect(Math.min(...texts.map((x) => parseInt(/(\d+)px/.exec(x.font)![1]!)))).toBeGreaterThanOrEqual(24);
      const rows = spec.props.rows;
      const shown = rows.length > 6 ? rows.slice(0, 5) : rows;
      for (const r of shown) {
        expect(t).toContain(r.ms !== undefined ? `${Math.round(r.ms)} ms` : `$${r.priceUsd.toFixed(4)}`);
        expect(t.some((x) => x.startsWith(r.tool.slice(0, 4)))).toBe(true);
      }
      if (rows.length > 6) {
        const hidden = rows.slice(5).reduce((s, r) => s + (r.costUsd ?? 0), 0);
        expect(t).toContain(`+${rows.length - 5} more`);
        expect(t).toContain(`$${hidden.toFixed(4)}`);
      }
      expect(t).toContain(`$${spec.props.spentUsd.toFixed(4)}`);
      const tick = texts.find((x) => x.text === spec.props.ticker.at(-1));
      expect(tick?.font).toMatch(/monospace/);
    }, 30_000);
  }
});
