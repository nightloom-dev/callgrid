// N4b: весь путь сессии на записях (--fake-llm, --fake-monid) против фейка Body (журнал сообщений + подача событий).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BodyToBrain, BrainToBody } from '../../src/contracts/index.ts';
import { brainFor } from '../../src/main.ts';
import { createSession } from '../../src/modules/brain/session.ts';
import { createFakeLlm } from '../../src/modules/llm/fake.ts';
import { createFakeMonid } from '../../src/modules/monid/fake.ts';

const QUERY = 'Сравни Sony WH-1000XM5, AirPods Max и Bose QC Ultra';

function fakeBody() {
  const log: BrainToBody[] = [];
  const monid = createFakeMonid();
  const run = monid.run.bind(monid);
  // живой run идёт секунды (§9): инструмент ещё в комнате, когда стрим даёт его хост-плитку (tool.bind)
  monid.run = async (...a) => { await new Promise((r) => setTimeout(r, 300)); return run(...a); };
  const session = brainFor(createFakeLlm(), monid).create((m) => log.push(m));
  const send = (e: { t: BodyToBrain['t'] } & Record<string, unknown>) => session.onEvent({ ts: Date.now(), ...e } as BodyToBrain);
  const of = <T extends BrainToBody['t']>(t: T) => log.filter((m): m is Extract<BrainToBody, { t: T }> => m.t === t);
  const tiles = () => of('tile.upsert').map((m) => m.tile);
  return { log, send, of, tiles };
}
/** Дать цепочке промисов/таймеров отработать. */
const settle = () => vi.advanceTimersByTimeAsync(500);

describe('сессия на записях', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('чат → стук с ценой → Admit → плитки по мере стрима → Mute и Kick без LLM', async () => {
    const b = fakeBody();
    void b.send({ t: 'chat.received', text: QUERY, from: 'human' });
    await settle();
    const knock = b.of('tool.knock');
    expect(knock.length).toBeGreaterThan(0);
    expect(knock[0]!.priceUsd).toBeGreaterThanOrEqual(0);
    expect(b.tiles().filter((t) => t.key !== 'switchboard')).toHaveLength(0); // стрим ждёт Admit
    const status = () => (b.tiles().filter((t) => t.key === 'switchboard').at(-1)!.props as { status: string }).status;
    expect(status()).toMatch(/tools waiting in the lobby/);

    for (const k of knock) void b.send({ t: 'lobby.admitted', toolId: k.toolId }); // впускаем всех: opinions-наборы нужны Mute
    await settle();
    const keys = new Set(b.tiles().map((t) => t.key));
    expect(keys.size).toBeGreaterThanOrEqual(3);
    expect(b.of('tool.status').some((m) => m.toolId === knock[0]!.toolId && m.state === 'running')).toBe(true);

    expect(b.of('tool.bind').length).toBeGreaterThan(0); // хост-плитка Query впустила инструмент
    const board = b.tiles().filter((t) => t.key === 'switchboard');
    expect(status()).toBe('ready'); // конец запроса
    expect(board.some((t) => (t.props as { status: string }).status === 'streaming UI…')).toBe(true);
    expect(board.length).toBeGreaterThan(0); // onTicker → props Switchboard
    expect((board.at(-1)!.props as { ticker: string[] }).ticker.length).toBeLessThanOrEqual(3);

    const toggle = b.tiles().find((t) => t.kind === 'FilterToggle')!;
    const n = b.log.length;
    void b.send({ t: 'tile.muted', key: toggle.key, muted: true, by: 'human' });
    await settle();
    const after = b.log.slice(n);
    expect(after.some((m) => m.t === 'speak.stop')).toBe(true);
    expect(after.some((m) => m.t === 'tile.upsert' && m.tile.kind === 'BarChart')).toBe(true);

    const card = b.tiles().find((t) => t.kind === 'ComparisonCard')!;
    const m = b.log.length;
    void b.send({ t: 'tile.kicked', key: card.key, by: 'human' });
    await settle();
    const removed = b.log.slice(m).filter((x) => x.t === 'tile.remove');
    expect(removed).toMatchObject([{ key: card.key, reason: 'kicked' }]);
  });

  it('Mute Switchboard → $0-only: стучатся только бесплатные', async () => {
    const paid = fakeBody();
    void paid.send({ t: 'chat.received', text: QUERY, from: 'human' });
    await settle();
    expect(paid.of('tool.knock').some((k) => k.priceUsd > 0)).toBe(true);

    const free = fakeBody();
    void free.send({ t: 'tile.muted', key: 'switchboard', muted: true, by: 'human' });
    await settle();
    void free.send({ t: 'chat.received', text: QUERY, from: 'human' });
    await settle();
    expect(free.of('tool.knock').every((k) => k.priceUsd === 0)).toBe(true);
  });

  it('непонятный запрос → chat.send, без стуков', async () => {
    const b = fakeBody();
    void b.send({ t: 'chat.received', text: 'асдф ??? сколько весит тишина в сравнении с борщом', from: 'human' });
    await settle();
    expect(b.of('chat.send')).toHaveLength(1);
    expect(b.of('tool.knock')).toHaveLength(0);
  });

  it('Deny: ledger denied, стрим стартует по решению всех стуков', async () => {
    const b = fakeBody();
    void b.send({ t: 'chat.received', text: QUERY, from: 'human' });
    await settle();
    for (const k of b.of('tool.knock')) void b.send({ t: 'lobby.denied', toolId: k.toolId, by: 'moderator' });
    await settle();
    expect(b.of('tool.status').some((m) => m.state === 'denied')).toBe(true);
  });

  it('denied без by — сбой входа: failed и стук альтернативы; с by — Deny: ни одного нового стука', async () => {
    const run = async (by?: string) => {
      const b = fakeBody();
      void b.send({ t: 'chat.received', text: QUERY, from: 'human' });
      await settle();
      const first = b.of('tool.knock').length;
      for (const k of b.of('tool.knock')) void b.send({ t: 'lobby.denied', toolId: k.toolId, ...(by ? { by } : {}) });
      await settle();
      return { first, total: b.of('tool.knock').length, states: b.of('tool.status').map((m) => m.state) };
    };
    const failed = await run();
    expect(failed.states).toContain('failed');
    expect(failed.total).toBeGreaterThan(failed.first);
    const denied = await run('moderator');
    expect(denied.states).toContain('denied');
    expect(denied.states).not.toContain('failed');
    expect(denied.total).toBe(denied.first);
  });
});

describe('жизненный цикл', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const chatEv = (text: string) => ({ t: 'chat.received' as const, text, from: 'human' });

  it('второй запрос во время generating не теряется: «в очереди», потом выполняется', async () => {
    const b = fakeBody();
    void b.send(chatEv(QUERY));
    await settle();
    void b.send({ t: 'lobby.admitted', toolId: b.of('tool.knock')[0]!.toolId });
    void b.send(chatEv('Сравни Sony XM4 и Bose 700'));
    expect(b.of('chat.send').some((m) => m.text.startsWith('В очереди'))).toBe(true);
    const n = b.of('tool.knock').length;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(b.of('tool.knock').length).toBeGreaterThan(n); // второй запрос дошёл до стуков
  });

  it('TTL не у brain (его держит server/sessions): за 20 мин session.end нет, события идут', async () => {
    const b = fakeBody();
    await vi.advanceTimersByTimeAsync(1_200_000);
    expect(b.of('session.end')).toHaveLength(0);
    void b.send(chatEv(QUERY));
    await settle();
    expect(b.of('tool.knock').length).toBeGreaterThan(0);
  });

  it('человек ушёл > 60 с → конец; вернулся — нет', async () => {
    const b = fakeBody();
    const h = { participantId: 'p', name: 'h', moderator: false };
    void b.send({ t: 'human.joined', ...h });
    void b.send({ t: 'human.left', ...h });
    await vi.advanceTimersByTimeAsync(30_000);
    void b.send({ t: 'human.joined', ...h });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(b.of('session.end')).toHaveLength(0);
    void b.send({ t: 'human.left', ...h });
    await vi.advanceTimersByTimeAsync(60_001);
    expect(b.of('session.end')).toMatchObject([{ reason: 'human left' }]);
  });
});

describe('плитка Switchboard: строки инструментов', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('engine.ready → плитка оператора; после run — строка tool/capability/state/priceUsd/costUsd/ms', async () => {
    const b = fakeBody();
    void b.send({ t: 'engine.ready', sessionId: 's' });
    await settle();
    expect(b.tiles().filter((t) => t.key === 'switchboard')).toMatchObject([{ kind: 'MonidSwitchboard', role: 'operator', order: 0, props: { rows: [] } }]);

    void b.send({ t: 'chat.received', text: QUERY, from: 'human' });
    await settle();
    const k = b.of('tool.knock')[0]!;
    void b.send({ t: 'lobby.admitted', toolId: k.toolId });
    await settle();
    const rows = (b.tiles().filter((t) => t.key === 'switchboard').at(-1)!.props as { rows: Record<string, unknown>[] }).rows;
    const row = rows.find((r) => r.capability === k.capability && r.priceUsd === k.priceUsd)!;
    expect(row).toMatchObject({ state: 'done', tool: expect.not.stringContaining('$') });
    expect(row.costUsd).toBeGreaterThanOrEqual(0);
    expect(row.ms).toBeGreaterThanOrEqual(0);
  });
});

describe('лимит запросов и onEnd', () => {
  const chatEv = (text: string) => ({ ts: 0, t: 'chat.received' as const, text, from: 'human' as const });
  const make = (extra: { maxRequests?: number }) => {
    const log: BrainToBody[] = [];
    const ends: string[] = [];
    const session = createSession({
      emit: (m) => log.push(m),
      plan: async () => ({ domain: 'other' }) as never, // запрос «не понят»: считается в лимит, стуков нет
      generate: async function* () {},
      makeLobby: () => ({}) as never,
      makeHost: () => ({}) as never,
      onEnd: (r) => ends.push(r),
      ...extra,
    });
    return { log, ends, session };
  };

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('запрос сверх maxRequests → session.end «limit» и один onEnd', async () => {
    const { log, ends, session } = make({ maxRequests: 2 });
    for (const q of ['раз', 'два']) { void session.onEvent(chatEv(q)); await settle(); }
    expect(ends).toEqual([]);
    void session.onEvent(chatEv('три'));
    await settle();
    expect(log.filter((m) => m.t === 'session.end')).toMatchObject([{ reason: 'limit' }]);
    expect(ends).toEqual(['limit']);
    void session.onEvent(chatEv('четыре'));
    await vi.advanceTimersByTimeAsync(600_001); // повторного onEnd нет
    expect(ends).toEqual(['limit']);
  });

  it('по времени brain сам не завершается: onEnd не зовётся (TTL — server/sessions)', async () => {
    const { ends } = make({});
    await vi.advanceTimersByTimeAsync(1_200_000);
    expect(ends).toEqual([]);
  });
});

describe('конец сессии во время генерации', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('TTL посреди generate (server/sessions.ts зовёт dispose): host.push больше не зовётся', async () => {
    const { createSession } = await import('../../src/modules/brain/session.ts');
    const pushed: string[] = [];
    let hostEnds = 0;
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const s = createSession({
      emit: () => {},
      plan: async () => ({ domain: 'products', mode: 'new', needs: [] }) as never,
      async *generate() { yield 'a'; await gate; yield 'b'; },
      makeLobby: () => ({ need: async () => null, admit: async () => {}, deny: () => {}, kick: async () => {} }),
      makeHost: () => ({
        push: (c) => { pushed.push(c); }, end: () => { hostEnds++; }, beginPatch() {}, newProgram() {},
        bind: () => undefined, kick() {}, mute() {}, answerPoll() {}, program: '',
      }),
    });
    s.onEvent({ t: 'chat.received', ts: 0, text: QUERY, from: 'human' } as BodyToBrain);
    await vi.advanceTimersByTimeAsync(500);
    expect(pushed).toEqual(['a']);
    s.dispose(); // TTL сервера (sessions.ts:23)
    release();
    await vi.advanceTimersByTimeAsync(10);
    expect(pushed).toEqual(['a']);
    expect(hostEnds).toBeLessThanOrEqual(1);
  });
});
