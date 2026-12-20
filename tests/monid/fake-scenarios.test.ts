import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeMonid, monidFromEnv } from '../../src/modules/monid/fake.ts';
import type { FakeScenario } from '../../src/modules/monid/fake.ts';
import { createLobby, type Row } from '../../src/modules/monid/lobby.ts';

type M = { t: string; toolId: string; badge?: string; state?: string };
const row = { text: 'x', evidence: 'x' };
function setup(sc?: FakeScenario) {
  const sent: M[] = [];
  const lobby = createLobby({ monid: createFakeMonid(sc), mapArgs: async () => ({}), extractRows: async () => [row] as Row[],
    emit: (m) => sent.push(m as unknown as M), canSpend: () => true, perRunMaxUsd: 0.01, progressMs: 1000 });
  const knocks = () => sent.filter((m) => m.t === 'tool.knock');
  const leaves = () => sent.filter((m) => m.t === 'tool.leave').map((m) => m.badge);
  return { lobby, knocks, leaves };
}
const tick = () => vi.advanceTimersByTimeAsync(0);

describe('fake-monid: сценарии AC-14', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it.each([
    ['empty', '$0.00 · empty'],
    ['timeout', '$0.00 · timed out'],
  ] as const)('%s: первичный уходит с бейджем, альтернатива стучится и после Admit отдаёт данные', async (sc, badge) => {
    const s = setup(sc);
    const p = s.lobby.need('opinions', { items: ['x'], source: 'reddit' }, 'reddit opinions discussions');
    await tick();
    await s.lobby.admit(s.knocks()[0]!.toolId);
    await tick();
    expect(s.leaves()).toEqual([badge]);
    await s.lobby.admit(s.knocks()[1]!.toolId); // Apify $0.06 > perRunMax — blocked by cap, дальше litescrape
    await tick();
    expect(s.knocks()).toHaveLength(3);
    await s.lobby.admit(s.knocks()[2]!.toolId); // у litescrape есть run-запись
    expect(await p).toEqual([row]);
  });

  it('slow: run висит до Kick, Kick → «kicked» и альтернатива', async () => {
    const s = setup('slow');
    const p = s.lobby.need('opinions', { items: ['x'], source: 'reddit' }, 'reddit opinions discussions');
    await tick();
    const id = s.knocks()[0]!.toolId;
    void s.lobby.admit(id);
    await vi.advanceTimersByTimeAsync(5000);
    expect(s.leaves()).toEqual([]); // ещё работает
    await s.lobby.kick(id);
    await tick();
    expect(s.leaves()).toEqual(['$0.00 · kicked']);
    await s.lobby.admit(s.knocks()[1]!.toolId);
    await tick();
    await s.lobby.admit(s.knocks()[2]!.toolId);
    expect(await p).toEqual([row]);
  });

  it('--fake-monid=<сценарий> разбирается, мусор — ошибка', () => {
    expect(monidFromEnv(['--fake-monid=slow'], {})).toBeTruthy();
    expect(() => monidFromEnv(['--fake-monid=x'], {})).toThrow();
  });
});

describe('fake-monid: TTS отдаёт аудио', () => {
  it('createSynth получает mp3 из fixtures без сети', async () => {
    const { createSynth } = await import('../../src/modules/monid/tts.ts');
    const r = await createSynth(createFakeMonid())('hello');
    expect(r?.audio?.length).toBeGreaterThan(10_000);
    expect(r?.mime).toBe('audio/mpeg');
  });
});

describe('fake-monid: places (AC-10)', () => {
  it('каждый кандидат places из discover имеет run-фикстуру с данными', async () => {
    const m = createFakeMonid();
    for (const [provider, endpoint] of [['litescrape', '/apple-maps/places'], ['everyinfra', '/tripadvisor/restaurants'], ['parallel', '/place-search']] as const) {
      const r = await m.run({ provider, endpoint, input: {}, maxCost: 1, idempotencyKey: provider });
      expect(r.state, provider).toBe('ok');
      expect(r.output).toBeTruthy();
    }
  });
});
