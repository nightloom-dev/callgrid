import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Monid, RunOutcome } from '../../src/modules/monid/client.ts';
import { createFakeMonid } from '../../src/modules/monid/fake.ts';
import { createLobby, type Row } from '../../src/modules/monid/lobby.ts';

const fx = (n: string) => JSON.parse(readFileSync(new URL(`../../fixtures/monid/${n}.json`, import.meta.url), 'utf8'));
type M = { t: string; toolId: string; badge?: string; state?: string; costUsd?: number; rows?: number; displayName: string; priceUsd: number };
const row = { day: 'Mon', tMax: 20, tMin: 12, summary: 'sun', evidence: 'x' };

function setup(over: Partial<Monid> = {}, llmRows: unknown[] = [row], canSpend: boolean | (() => boolean) = true) {
  const sent: M[] = [];
  const extractRows = vi.fn(async () => llmRows as Row[]);
  const lobby = createLobby({ monid: { ...createFakeMonid(), ...over }, mapArgs: async () => ({ queryParams: { q: 1 } }), extractRows, emit: (m) => sent.push(m as unknown as M), canSpend: typeof canSpend === 'function' ? canSpend : () => canSpend, perRunMaxUsd: 0.01, progressMs: 1000 });
  const statuses = () => sent.filter((m) => m.t === 'tool.status');
  return { lobby, sent, statuses, extractRows, tools: () => sent.filter((m) => m.t === 'tool.knock'), knock0: () => sent.find((m) => m.t === 'tool.knock')! };
}
const args = { city: 'Lisbon', days: 3 };
const tick = () => vi.advanceTimersByTimeAsync(0);

describe('lobby', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('Idempotency-Key is unique across lobby instances (same toolId) and stable within an instance', async () => {
    const keys: string[] = [];
    for (let i = 0; i < 2; i++) {
      const run = vi.fn(createFakeMonid().run);
      const s = setup({ run });
      const p = s.lobby.need('weather', args, 'weather forecast');
      await tick();
      await s.lobby.admit(s.knock0().toolId);
      await p;
      keys.push(run.mock.calls[0]![0].idempotencyKey);
    }
    expect(keys[0]).toMatch(/-tool-1$/);
    expect(keys[1]).toMatch(/-tool-1$/);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('Admit → run → rows from extractRows', async () => {
    const s = setup({}, [row]);
    const p = s.lobby.need('weather', args, 'weather forecast');
    await tick();
    const k = s.knock0();
    expect(k.displayName).toContain('·');
    await s.lobby.admit(k.toolId);
    expect(await p).toEqual([row]);
    expect(s.statuses().filter((m) => m.state === 'done')).toHaveLength(1);
    expect(s.statuses().find((m) => m.state === 'done')).toMatchObject({ rows: 1 });
    expect(s.sent.at(-1)).toMatchObject({ t: 'tool.leave' });
  });

  it('0 rows → "$0.0009 · empty" (actual cost), the next candidate knocks', async () => {
    const s = setup({}, []);
    const p = s.lobby.need('weather', args, 'weather forecast');
    await tick();
    await s.lobby.admit(s.knock0().toolId);
    expect(s.tools().length).toBeGreaterThan(1);
    expect(s.sent.find((m) => m.t === 'tool.leave')?.badge).toMatch(/^\$0\.00\d+ · empty$/);
    expect(s.statuses().some((m) => m.state === 'empty')).toBe(true);
    void p;
  });

  it('empty provider 404 with cost 0 → "$0.00 · empty"', async () => {
    const s = setup({ run: async () => ({ state: 'empty', costUsd: 0, ms: 5 }) as RunOutcome });
    void s.lobby.need('weather', args, 'weather forecast');
    await tick();
    await s.lobby.admit(s.knock0().toolId);
    expect(s.sent.find((m) => m.t === 'tool.leave')?.badge).toBe('$0.00 · empty');
  });

  it('Deny: no run, "$0.00 · denied", alternatives do not knock, result null', async () => {
    const run = vi.fn();
    const s = setup({ run });
    const p = s.lobby.need('weather', args, 'weather forecast');
    await tick();
    const n = s.tools().length;
    s.lobby.deny(s.knock0().toolId);
    expect(await p).toBeNull();
    expect(run).not.toHaveBeenCalled();
    expect(s.tools()).toHaveLength(n);
    expect(s.sent.find((m) => m.t === 'tool.leave')?.badge).toBe('$0.00 · denied');
  });

  it('cap: blocked, "blocked by cap $0.00", the run does not start', async () => {
    const run = vi.fn();
    const s = setup({ run }, [row], false);
    void s.lobby.need('weather', args, 'weather forecast');
    await tick();
    await s.lobby.admit(s.knock0().toolId);
    expect(run).not.toHaveBeenCalled();
    expect(s.sent.find((m) => m.t === 'tool.status' && m.state === 'blocked')).toBeTruthy();
    expect(s.sent.find((m) => m.t === 'tool.leave')?.badge).toBe('$0.00 · blocked by cap');
  });

  it('Kick of a working tool: signal abort → stop, "$0.00 · kicked", the next one knocks', async () => {
    const run = vi.fn((a: { signal?: AbortSignal }) => new Promise<RunOutcome>((res) =>
      a.signal!.addEventListener('abort', () => res({ state: 'stopped', costUsd: 0, ms: 3 }))));
    const s = setup({ run: run as unknown as Monid['run'] });
    void s.lobby.need('weather', args, 'weather forecast');
    await tick();
    const id = s.knock0().toolId;
    const adm = s.lobby.admit(id);
    await tick();
    await vi.advanceTimersByTimeAsync(2500); // progress
    expect(s.sent.filter((m) => m.t === 'tool.status' && m.state === 'running').length).toBeGreaterThan(2);
    await s.lobby.kick(id);
    await adm;
    expect(s.sent.find((m) => m.t === 'tool.leave')?.badge).toBe('$0.00 · kicked');
    expect(s.tools().length).toBe(3); // primary + premium + failover
    expect(s.sent.filter((m) => m.t === 'tool.leave')).toHaveLength(1);
  });

  it('no alternatives → null ("no source"); maxCost = price × 1.2', async () => {
    const one = fx('discover-weather-forecast').results.filter((r: { provider: string }) => r.provider === 'crawl4ai').slice(0, 1);
    const run = vi.fn(async () => ({ state: 'failed', costUsd: 0, ms: 1, error: 'x' }) as RunOutcome);
    const s = setup({ discover: async () => one, run });
    const p = s.lobby.need('weather', args, 'w');
    await tick();
    const k = s.knock0();
    await s.lobby.admit(k.toolId);
    expect(await p).toBeNull();
    expect((run.mock.calls[0] as unknown as [{ maxCost: number }])[0].maxCost).toBeCloseTo(k.priceUsd * 1.2);
  });

  it('primary failed, queue empty, premium waits for Admit → not "no source"; Deny of the premium → null', async () => {
    const two = fx('discover-weather-forecast').results.filter((r: { provider: string }) => ['crawl4ai', 'accuweather'].includes(r.provider));
    const run = vi.fn(async () => ({ state: 'failed', costUsd: 0, ms: 1, error: 'x' }) as RunOutcome);
    const s = setup({ discover: async () => two, run });
    let out: unknown = 'pending';
    void s.lobby.need('weather', args, 'w').then((v) => { out = v; });
    await tick();
    const [cheap, premium] = s.sent.filter((m) => m.t === 'tool.knock');
    expect(premium).toBeTruthy();
    await s.lobby.admit(cheap!.toolId);
    await tick();
    expect(out).toBe('pending');
    s.lobby.deny(premium!.toolId);
    await tick();
    expect(out).toBeNull();
  });

  const disc = (...names: string[]) => fx('discover-weather-forecast').results.filter((r: { provider: string }) => names.includes(r.provider));

  it('settle(rows) closed the need → Kick of a waiting premium does not knock alternatives', async () => {
    const s = setup();
    const p = s.lobby.need('weather', args, 'weather forecast');
    await tick();
    const [primary, premium] = s.tools();
    expect(premium).toBeTruthy();
    await s.lobby.admit(primary!.toolId);
    expect(await p).toEqual([row]);
    const before = s.tools().length;
    await s.lobby.kick(premium!.toolId);
    await tick();
    expect(s.tools()).toHaveLength(before);
  });

  it('LLM throws → failover to the next one, the need does not hang', async () => {
    const s = setup();
    const lobby = createLobby({ monid: createFakeMonid(), mapArgs: async () => null, extractRows: async () => [], emit: (m) => s.sent.push(m as unknown as M), canSpend: () => true, perRunMaxUsd: 0.01 });
    let out: unknown = 'pending';
    void lobby.need('weather', args, 'weather forecast').then((v) => { out = v; });
    await tick();
    for (let i = 0; i < 6 && out === 'pending'; i++) {
      const k = s.sent.filter((m) => m.t === 'tool.knock' && !s.sent.some((r) => r.t === 'tool.leave' && r.toolId === m.toolId)).at(-1);
      if (k) await lobby.admit(k.toolId);
      await tick();
    }
    expect(out).toBeNull();
    expect(s.statuses().some((m) => m.state === 'failed')).toBe(true);
    expect(s.sent.filter((m) => m.t === 'tool.leave').length).toBeGreaterThan(1);
  });

  it('inspect throws → the candidate is skipped, the need resolves', async () => {
    const s = setup({ inspect: async () => { throw new Error('boom'); } });
    expect(await s.lobby.need('weather', args, 'weather forecast')).toBeNull();
  });

  it('Kick during extraction: tool.status has the actual run price', async () => {
    let release!: (v: Row[]) => void;
    const s = setup();
    const lobby = createLobby({
      monid: createFakeMonid(), emit: (m) => s.sent.push(m as unknown as M), canSpend: () => true, perRunMaxUsd: 0.01,
      mapArgs: async () => ({ queryParams: {} }),
      extractRows: () => new Promise<Row[]>((r) => { release = r as typeof release; }),
    });
    void lobby.need('weather', args, 'weather forecast');
    await tick();
    const k = s.knock0();
    const adm = lobby.admit(k.toolId);
    await tick();
    await lobby.kick(k.toolId);
    release([row]);
    await adm;
    const stopped = s.statuses().find((m) => m.state === 'stopped');
    expect(stopped).toBeDefined();
    expect(stopped!.costUsd).toBeGreaterThan(0);
    expect(s.sent.find((m) => m.t === 'tool.leave')?.badge).toMatch(/^\$0\.\d*[1-9]\d* · kicked$/);
  });

  it('free primary: an expensive alternative does not knock as premium', async () => {
    const free = { ...disc('crawl4ai')[0], price: { type: 'PER_CALL', amount: { value: 0, currency: 'USD' } }, score: 0.1 };
    const paid = disc('accuweather')[0];
    const s = setup({ discover: async () => [free, paid] });
    void s.lobby.need('weather', args, 'w');
    await tick();
    expect(s.tools()).toHaveLength(1);
  });

  it('a repeated Admit does not start a second run', async () => {
    const run = vi.fn(async () => ({ state: 'ok', costUsd: 0.001, ms: 1, output: {} }) as RunOutcome);
    const s = setup({ run });
    void s.lobby.need('weather', args, 'weather forecast');
    await tick();
    const id = s.knock0().toolId;
    await Promise.all([s.lobby.admit(id), s.lobby.admit(id)]);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('a repeated Admit and Deny of a working tool with the cap used up are ignored: no blocked/failover/leave', async () => {
    let ok = true;
    const run = vi.fn(() => new Promise<RunOutcome>(() => {}));
    const s = setup({ run: run as unknown as Monid['run'] }, [row], () => ok);
    void s.lobby.need('weather', args, 'weather forecast');
    await tick();
    const id = s.knock0().toolId;
    const n = s.tools().length;
    void s.lobby.admit(id);
    await tick();
    ok = false; // the first run's hold used up the cap
    await s.lobby.admit(id);
    s.lobby.deny(id);
    await tick();
    expect(s.sent.filter((m) => m.t === 'tool.leave')).toHaveLength(0);
    expect(s.tools()).toHaveLength(n);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe('lobby prices for several products', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const items = ['Sony', 'AirPods', 'Bose'];
  const go = async (fail?: string) => {
    const inputs: string[] = [];
    const keys: string[] = [];
    const run = vi.fn(async (r: { input: object; idempotencyKey: string }) => {
      const q = (r.input as { q: string }).q;
      inputs.push(q); keys.push(r.idempotencyKey);
      return (q === fail ? { state: 'failed', costUsd: 0, ms: 5 } : { state: 'ok', costUsd: 0.001, ms: q === 'Bose' ? 30 : 10, output: q }) as RunOutcome;
    });
    const sent: M[] = [];
    const lobby = createLobby({ monid: { ...createFakeMonid(), run: run as unknown as Monid['run'] },
      mapArgs: async (a) => ({ q: (a as { items: string[] }).items.join(',') }),
      extractRows: async (_c, o) => [{ item: o, evidence: 'x' }] as Row[],
      emit: (m) => sent.push(m as unknown as M), canSpend: () => true, perRunMaxUsd: 0.01 });
    const p = lobby.need('prices', { items }, 'product prices comparison');
    await tick();
    await lobby.admit(sent.find((m) => m.t === 'tool.knock')!.toolId);
    return { rows: await p, inputs, keys, sent };
  };

  it('3 products → 3 runs with different q, rows from all, costUsd is the sum, ms the max', async () => {
    const r = await go();
    expect(r.inputs.sort()).toEqual(['AirPods', 'Bose', 'Sony']);
    expect(new Set(r.keys).size).toBe(3);
    expect(r.rows?.map((x) => x.item).sort()).toEqual(['AirPods', 'Bose', 'Sony']);
    const done = r.sent.find((m) => m.t === 'tool.status' && m.state === 'done') as unknown as { costUsd: number; ms: number };
    expect(done.costUsd).toBeCloseTo(0.003);
    expect(done.ms).toBe(30);
  });

  it('one run failed → rows from the other two', async () => {
    const r = await go('AirPods');
    expect(r.rows?.map((x) => x.item).sort()).toEqual(['Bose', 'Sony']);
  });
});
