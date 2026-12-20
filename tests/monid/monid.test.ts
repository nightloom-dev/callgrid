import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMonid, estimatePrice, knockData, pickCandidates } from '../../src/modules/monid/client.ts';
import type { DiscoverItem } from '../../src/modules/monid/client.ts';
import { createFakeMonid, monidFromEnv } from '../../src/modules/monid/fake.ts';

const fx = (n: string) => JSON.parse(readFileSync(new URL(`../../fixtures/monid/${n}.json`, import.meta.url), 'utf8'));
const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const item = (provider: string, v: number, score: number, status = 'healthy', type: 'PER_CALL' | 'PER_RESULT' = 'PER_CALL'): DiscoverItem =>
  ({ provider, endpoint: '/x', price: { type, amount: { value: v, currency: 'USD' } }, score, metrics: { status } });

describe('prices and candidates', () => {
  it('estimatePrice: PER_CALL, PER_RESULT×limit+flatFee, TIERED→default', () => {
    expect(estimatePrice(item('a', 0.002, 1).price)).toBe(0.002);
    expect(estimatePrice({ ...item('a', 0.001, 1, 'healthy', 'PER_RESULT').price, flatFee: { value: 0.005 } })).toBeCloseTo(0.015);
    const tiered = fx('discover-web-search').results.find((r: DiscoverItem) => r.price.type === 'TIERED');
    expect(estimatePrice(tiered.price)).toBe(tiered.price.default.amount.value);
  });

  it('each of the 5 S7 phrases gets 3–4+ candidates; the primary is the cheapest of the best', () => {
    for (const n of ['product-prices-comparison', 'reddit-opinions-discussions', 'weather-forecast', 'places-nearby-restaurants', 'web-search']) {
      const items = fx(`discover-${n}`).results as DiscoverItem[];
      const c = pickCandidates(items, 0.01);
      expect(c.length).toBeGreaterThanOrEqual(3);
      expect(c.length).toBeLessThanOrEqual(5);
      const top4 = items.filter((i) => i.metrics?.status !== 'outage' && estimatePrice(i.price) <= 0.1).sort((a, b) => b.score - a.score).slice(0, 4).map((i) => estimatePrice(i.price));
      expect(estimatePrice(c[0]!.price)).toBeLessThanOrEqual(Math.min(...top4));
    }
  });

  it('drops outage and price > PER_RUN_MAX×10; a premium ≥10× and higher by score knocks', () => {
    const items = [item('cheap', 0.001, 0.5), item('dead', 0.001, 0.9, 'outage'), item('huge', 0.2, 0.95), item('prem', 0.02, 0.8)];
    const c = pickCandidates(items, 0.01).map((i) => i.provider);
    expect(c).not.toContain('dead');
    expect(c).not.toContain('huge');
    expect(c).toEqual(['cheap', 'prem']);
  });

  it('displayName: emoji, name, price to 4 places, p50', () => {
    const c = fx('discover-weather-forecast').results.find((r: DiscoverItem) => r.provider === 'crawl4ai');
    const k = knockData('weather', c);
    expect(k.displayName).toMatch(/^⛅ Crawl4AI · \$0\.00(09|10) · ~2\.6s$/);
    expect(k.priceUsd).toBeCloseTo(0.00095);
  });
});

describe('fake-monid reads fixtures', () => {
  it('knockCandidates: 3–5 candidates, price and p50 from inspect, knock name', async () => {
    const m = createFakeMonid();
    const picked = pickCandidates(await m.discover('weather forecast', 8), 0.01);
    const k = await Promise.all(picked.map(async (c) => {
      const inspect = await m.inspect(c.provider, c.endpoint);
      return { candidate: c, inspect, ...knockData('weather', inspect) };
    }));
    expect(k.length).toBeGreaterThanOrEqual(3);
    const open = k.find((x) => x.candidate.provider === 'crawl4ai')!;
    expect(open.priceUsd).toBe(estimatePrice(open.inspect.price));
    expect(open.displayName).toMatch(/^⛅ Crawl4AI · \$0\.00(09|10) · ~/);
  });

  it('discover → inspect → run → balance; empty and failing', async () => {
    const m = createFakeMonid();
    const found = await m.discover('weather forecast Lisbon', 3);
    expect(found).toHaveLength(3);
    const ins = await m.inspect('crawl4ai', '/open-meteo/forecast');
    expect(ins.price.amount.value).toBe(0.00095);
    expect((await m.run({ provider: 'crawl4ai', endpoint: '/open-meteo/forecast', input: {}, maxCost: 0.002, idempotencyKey: 'k' })).state).toBe('ok');
    expect((await m.run({ provider: 'sft', endpoint: '/free/reddit/comments', input: {}, maxCost: 0.002, idempotencyKey: 'k' })).state).toBe('ok'); // two recordings (404 and with data): the fake takes the one with data; 404 is covered below via fx
    expect((await m.run({ provider: 'scrapecreators', endpoint: '/reddit/search', input: {}, maxCost: 0.0001, idempotencyKey: 'k' })).error).toBe('MAX_COST_EXCEEDED');
    expect((await m.balance()).balance).toBe(1);
  });

  it('--fake-monid is forbidden in production', () => {
    expect(() => monidFromEnv(['--fake-monid'], { NODE_ENV: 'production' })).toThrow();
    expect(monidFromEnv(['--fake-monid'], {})).toBeTruthy();
  });
});

describe('fetch client (fixtures instead of network)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('discover/inspect/balance: Bearer and request bodies', async () => {
    const f = vi.fn(async (url: string) => res(200, url.endsWith('/discover') ? fx('discover-web-search')
      : url.endsWith('/inspect') ? fx('inspect-crawl4ai-open-meteo') : fx('wallet-balance')));
    const m = createMonid({ apiKey: 'k', fetch: f as unknown as typeof fetch });
    expect((await m.discover('web search')).length).toBeGreaterThan(2);
    expect((await m.inspect('crawl4ai', '/open-meteo/forecast')).provider).toBe('crawl4ai');
    expect(await m.balance()).toEqual({ balance: 1, held: 0 });
    const init = (f.mock.calls[0] as unknown[])[1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer k');
    expect(JSON.parse(init.body as string)).toEqual({ query: 'web search', limit: 8 });
  });

  const runArgs = { provider: 'scrapecreators', endpoint: '/reddit/search', input: { queryParams: { query: 'x' } }, maxCost: 0.0023, idempotencyKey: 'tool-1' };

  it('Idempotency-Key: Cyrillic/long key → sha256 hex, stable; ASCII unchanged', async () => {
    const f = vi.fn(async () => res(200, fx('run-reddit-search')));
    const m = createMonid({ apiKey: 'k', fetch: f as unknown as typeof fetch });
    const hdr = (i: number) => (((f.mock.calls[i] as unknown[])[1] as RequestInit).headers as Record<string, string>)['Idempotency-Key'];
    for (const k of ['tts-1-Sony — лучший выбор', 'tts-1-Sony — лучший выбор', 'x'.repeat(65)]) expect((await m.run({ ...runArgs, idempotencyKey: k })).state).toBe('ok');
    expect(hdr(0)).toMatch(/^[0-9a-f]{64}$/);
    expect(hdr(1)).toBe(hdr(0));
    expect(hdr(2)).toMatch(/^[0-9a-f]{64}$/);
    await m.run(runArgs);
    expect(hdr(3)).toBe('tool-1');
  });

  it('sync 200: ok, actual cost, Idempotency-Key', async () => {
    const f = vi.fn(async () => res(200, fx('run-reddit-search')));
    const o = await createMonid({ apiKey: 'k', fetch: f as unknown as typeof fetch }).run(runArgs);
    expect(o).toMatchObject({ state: 'ok', costUsd: 0.00188 });
    expect(((f.mock.calls[0] as unknown[])[1] as RequestInit).headers).toMatchObject({ 'Idempotency-Key': 'tool-1' });
    // live Monid: `output` is a query parameter; in the body it gives 400 VALIDATION_FAILED (kqg.13)
    expect((f.mock.calls[0] as unknown[])[0]).toBe('https://api.monid.ai/v1/run?output=inline');
    expect(JSON.parse(((f.mock.calls[0] as unknown[])[1] as RequestInit).body as string)).not.toHaveProperty('output');
  });

  it('free provider 404 → empty; a paid empty list stays ok with the actual cost (0 rows → empty is decided by extraction)', async () => {
    const run = (n: string) => createMonid({ apiKey: 'k', fetch: (async () => res(200, fx(n))) as unknown as typeof fetch }).run(runArgs);
    expect(await run('run-free-reddit-404')).toMatchObject({ state: 'empty', costUsd: 0 });
    expect(await run('run-reddit-empty')).toMatchObject({ state: 'ok', costUsd: 0.00188 });
  });

  it('MAX_COST_EXCEEDED (400) → failed, cost 0', async () => {
    const f = async () => res(400, fx('run-maxcost-exceeded'));
    const o = await createMonid({ apiKey: 'k', fetch: f as unknown as typeof fetch }).run(runArgs);
    expect(o).toMatchObject({ state: 'failed', costUsd: 0, error: 'MAX_COST_EXCEEDED' });
  });

  it('async 202: poll every 500 ms until COMPLETED', async () => {
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return res(202, { runId: 'r1', status: 'RUNNING' });
      return f.mock.calls.length < 4 ? res(200, { runId: 'r1', status: 'RUNNING' }) : res(200, fx('run-reddit-search'));
    });
    const p = createMonid({ apiKey: 'k', fetch: f as unknown as typeof fetch }).run(runArgs);
    await vi.advanceTimersByTimeAsync(1500);
    expect(await p).toMatchObject({ state: 'ok', costUsd: 0.00188 });
    expect(f.mock.calls.filter(([u]) => String(u).endsWith('/runs/r1'))).toHaveLength(3);
  });

  it('8 s timeout: stop by runId, state timeout', async () => {
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/stop')) return res(200, { status: 'STOPPED' });
      if (init?.method === 'POST') return res(202, { runId: 'r2', status: 'RUNNING' });
      return res(200, { runId: 'r2', status: 'RUNNING' });
    });
    const p = createMonid({ apiKey: 'k', fetch: f as unknown as typeof fetch }).run(runArgs);
    await vi.advanceTimersByTimeAsync(7_900);
    expect(f.mock.calls.some(([u]) => String(u).endsWith('/stop'))).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(await p).toMatchObject({ state: 'timeout', costUsd: 0 });
    expect(f.mock.calls.some(([u]) => String(u).endsWith('/runs/r2/stop'))).toBe(true);
  });
  it('RUN_TIMEOUT_MS from env: 12000, a 10 s run is not a timeout; without env, timeout at 8 s', async () => {
    let t0 = Date.now();
    const f = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return res(202, { runId: 'r3', status: 'RUNNING' });
      return Date.now() - t0 >= 10_000 ? res(200, fx('run-reddit-search')) : res(200, { runId: 'r3', status: 'RUNNING' });
    });
    vi.stubGlobal('fetch', f);
    try {
      t0 = Date.now();
      const withEnv = monidFromEnv([], { MONID_API_KEY: 'k', RUN_TIMEOUT_MS: '12000' }).run(runArgs);
      await vi.advanceTimersByTimeAsync(10_500);
      expect(await withEnv).toMatchObject({ state: 'ok' });
      for (const bad of [undefined, '', 'abc', '-5']) {
        t0 = Date.now();
        const p = monidFromEnv([], { MONID_API_KEY: 'k', RUN_TIMEOUT_MS: bad }).run(runArgs);
        await vi.advanceTimersByTimeAsync(8_100);
        expect(await p).toMatchObject({ state: 'timeout' });
      }
    } finally { vi.unstubAllGlobals(); }
  });
});
