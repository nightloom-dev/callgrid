import { describe, expect, it, vi } from 'vitest';
import { createFakeMonid } from '../../src/modules/monid/fake.ts';
import { createLobby } from '../../src/modules/monid/lobby.ts';
import { createDaily, createSpend, DEFAULT_LIMITS, limitsFromEnv } from '../../src/modules/monid/spend.ts';

const L = { ...DEFAULT_LIMITS };
describe('spend cap (AC-15)', () => {
  it('env: значения и мусор → default', () => {
    expect(limitsFromEnv({ SESSION_CAP_USD: '0.002', MAX_PROMPTS_PER_SESSION: 'x' })).toMatchObject({ sessionCapUsd: 0.002, maxPrompts: 8 });
  });
  it('spent + held + estimate ≤ cap', () => {
    const s = createSpend({ ...L, sessionCapUsd: 0.002 }, createDaily());
    expect(s.canSpend(0.0015)).toBe(true);
    s.hold(0.0015);
    expect(s.canSpend(0.001)).toBe(false);
    s.settle(0.0015, 0.0015);
    expect(s.canSpend(0.001)).toBe(false);
    expect(s.canSpend(0.0004)).toBe(true);
    expect(s.canSpend(0)).toBe(true);
  });
  it('per-run max', () => expect(createSpend(L, createDaily()).canSpend(0.02)).toBe(false));
  it('Mute → $0-only, unmute → paid; TTS выключен в $0-only', () => {
    const s = createSpend(L, createDaily());
    s.setMuted(true);
    expect([s.mode(), s.canSpend(0.001), s.canSpend(0), s.ttsAllowed()]).toEqual(['$0-only', false, true, false]);
    s.setMuted(false);
    expect([s.mode(), s.canSpend(0.001), s.ttsAllowed()]).toEqual(['paid', true, true]);
  });
  it('глобальный cap → все сессии $0-only, unmute не помогает; новые сутки сбрасывают', () => {
    let now = Date.UTC(2026, 11, 19, 23, 0);
    const daily = createDaily(() => now);
    const lim = { ...L, globalDailyCapUsd: 0.005 };
    const a = createSpend(lim, daily), b = createSpend(lim, daily);
    a.settle(0, 0.005);
    expect([a.mode(), b.mode()]).toEqual(['$0-only', '$0-only']);
    b.setMuted(false);
    expect(b.canSpend(0.001)).toBe(false);
    now += 2 * 3600_000;
    expect(b.mode()).toBe('paid');
  });
  it('холд одной сессии учитывается глобальным cap других', () => {
    const daily = createDaily();
    const lim = { ...L, globalDailyCapUsd: 0.01 };
    const a = createSpend(lim, daily), b = createSpend(lim, daily);
    a.hold(0.008);
    expect([b.canSpend(0.003), b.canSpend(0.002)]).toEqual([false, true]);
    a.settle(0.008, 0.004);
    expect(b.canSpend(0.006)).toBe(true);
    expect(b.canSpend(0.007)).toBe(false);
  });
  it('лимиты подсказок и LLM', () => {
    const daily = createDaily();
    const s = createSpend({ ...L, maxPrompts: 2, maxLlmCalls: 3, globalDailyLlmCalls: 4 }, daily);
    expect([s.prompt(), s.prompt(), s.prompt()]).toEqual([true, true, false]);
    expect([s.llmCall(), s.llmCall(), s.llmCall(), s.llmCall()]).toEqual([true, true, true, false]);
    const t = createSpend({ ...L, globalDailyLlmCalls: 4 }, daily);
    expect([t.llmCall(), t.llmCall()]).toEqual([true, false]);
  });
  it('board: режим, потолок, сумма', () => {
    const s = createSpend(L, createDaily());
    s.settle(0, 0.004);
    expect(s.board()).toEqual({ mode: 'paid', capUsd: 0.03, spentUsd: 0.004 });
  });
});

describe('lobby + spend', () => {
  const mk = (spend: ReturnType<typeof createSpend>, monid = createFakeMonid()) => {
    const sent: { t: string; toolId?: string; priceUsd?: number; badge?: string }[] = [];
    const lobby = createLobby({ monid, mapArgs: async () => ({}),
      extractRows: async () => [{ day: 'Mon', tMax: 1, tMin: 0, summary: 's', evidence: 'x' }], emit: (m) => sent.push(m as never), canSpend: (e) => spend.canSpend(e),
      hold: (e) => spend.hold(e), settle: (e, c) => spend.settle(e, c), zeroOnly: () => spend.mode() === '$0-only', perRunMaxUsd: spend.limits.perRunMaxUsd });
    return { lobby, sent };
  };
  it('cap сессии 0.0001: run не стартует — «blocked by cap $0.00»', async () => {
    const spend = createSpend({ ...L, sessionCapUsd: 0.0001 }, createDaily());
    const { lobby, sent } = mk(spend);
    void lobby.need('weather', { city: 'Lisbon', days: 3 }, 'weather forecast');
    await vi.waitFor(() => expect(sent.some((m) => m.t === 'tool.knock')).toBe(true));
    await lobby.admit(sent.find((m) => m.t === 'tool.knock')!.toolId!);
    expect(sent.find((m) => m.t === 'tool.leave')?.badge).toBe('$0.00 · blocked by cap');
    expect(spend.spent()).toBe(0);
  });
  it('$0-only: платные не стучатся; paid-run учитывается и холд снимается', async () => {
    const spend = createSpend(L, createDaily());
    const { lobby, sent } = mk(spend);
    spend.setMuted(true);
    const r = await lobby.need('weather', { city: 'Lisbon', days: 3 }, 'weather forecast');
    expect(sent.filter((m) => m.t === 'tool.knock' && (m.priceUsd ?? 0) > 0)).toEqual([]);
    expect(r).toBeNull();
    spend.setMuted(false);
    void lobby.need('weather', { city: 'Lisbon', days: 3 }, 'weather forecast');
    await vi.waitFor(() => expect(sent.some((m) => m.t === 'tool.knock')).toBe(true));
    await lobby.admit(sent.find((m) => m.t === 'tool.knock')!.toolId!);
    expect(spend.spent()).toBeGreaterThan(0);
    expect(spend.held()).toBe(0);
  });
  it('$0-only: бесплатный кандидат стучится и запускается', async () => {
    const spend = createSpend(L, createDaily());
    spend.setMuted(true);
    const base = createFakeMonid();
    const free = { ...(await base.discover('weather forecast'))[1]!, price: { type: 'PER_CALL', amount: { value: 0, currency: 'USD' } } };
    const run = vi.fn(async () => ({ state: 'ok' as const, costUsd: 0, ms: 1, output: {} }));
    const { lobby, sent } = mk(spend, { ...base, discover: async () => [free as never], inspect: async () => free as never, run });
    const p = lobby.need('weather', { city: 'Lisbon', days: 3 }, 'weather forecast');
    await vi.waitFor(() => expect(sent.some((m) => m.t === 'tool.knock')).toBe(true));
    expect(sent.find((m) => m.t === 'tool.knock')?.priceUsd).toBe(0);
    await lobby.admit(sent.find((m) => m.t === 'tool.knock')!.toolId!);
    expect(await p).toHaveLength(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(spend.spent()).toBe(0);
  });
});
