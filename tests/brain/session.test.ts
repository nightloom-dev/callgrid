// N4b: весь путь сессии на записях (--fake-llm, --fake-monid) против фейка Body (журнал сообщений + подача событий).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BodyToBrain, BrainToBody } from '../../src/contracts/index.ts';
import { brainFor } from '../../src/main.ts';
import { createSession } from '../../src/modules/brain/session.ts';
import { createHost } from '../../src/modules/openui/host.ts';
import { library } from '../../src/modules/openui/library.ts';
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
    // привязанный инструмент: kicked несёт key и toolId — плитка уходит из программы, не только из лобби
    const card2 = b.tiles().find((t) => t.kind === 'ComparisonCard' && t.key !== card.key)!;
    const m2 = b.log.length;
    void b.send({ t: 'tile.kicked', key: card2.key, toolId: 'done-tool', by: 'human' });
    await settle();
    expect(b.log.slice(m2).filter((x) => x.t === 'tile.remove')).toMatchObject([{ key: card2.key, reason: 'kicked' }]);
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

  it('Mute и unmute Switchboard сразу меняют mode на плитке', async () => {
    const b = fakeBody();
    const mode = () => (b.tiles().filter((t) => t.key === 'switchboard').at(-1)!.props as { mode: string }).mode;
    void b.send({ t: 'engine.ready', sessionId: 's' });
    void b.send({ t: 'tile.muted', key: 'switchboard', muted: true, by: 'human' });
    await settle();
    expect(mode()).toBe('$0-only');
    void b.send({ t: 'tile.muted', key: 'switchboard', muted: false, by: 'human' });
    await settle();
    expect(mode()).toBe('paid');
  });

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

describe('лимит запросов', () => {
  const chatEv = (text: string) => ({ ts: 0, t: 'chat.received' as const, text, from: 'human' as const });
  const make = (extra: { maxRequests?: number }) => {
    const log: BrainToBody[] = [];
    const session = createSession({
      emit: (m) => log.push(m),
      plan: async () => ({ domain: 'other' }) as never, // запрос «не понят»: считается в лимит, стуков нет
      generate: async function* () {},
      makeLobby: () => ({}) as never,
      makeHost: () => ({}) as never,
      ...extra,
    });
    return { log, session };
  };

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('запрос сверх maxRequests → один session.end «limit»', async () => {
    const { log, session } = make({ maxRequests: 2 });
    for (const q of ['раз', 'два']) { void session.onEvent(chatEv(q)); await settle(); }
    expect(log.filter((m) => m.t === 'session.end')).toEqual([]);
    void session.onEvent(chatEv('три'));
    await settle();
    expect(log.filter((m) => m.t === 'session.end')).toMatchObject([{ reason: 'limit' }]);
    void session.onEvent(chatEv('четыре'));
    await vi.advanceTimersByTimeAsync(600_001); // повторного session.end нет
    expect(log.filter((m) => m.t === 'session.end')).toHaveLength(1);
  });

  it('по времени brain сам не завершается (TTL — server/sessions)', async () => {
    const { log } = make({});
    await vi.advanceTimersByTimeAsync(1_200_000);
    expect(log.filter((m) => m.t === 'session.end')).toEqual([]);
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

describe('привязанный и транзитные инструменты (R-13, §5.7)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const mk = (bindable: boolean) => {
    const out: BrainToBody[] = [];
    let emitLobby: (m: never) => void = () => {};
    const s = createSession({
      emit: (m) => out.push(m),
      plan: async () => ({ domain: 'products', mode: 'new', needs: [{ capability: 'prices', args: {}, discover: 'q' }] }) as never,
      async *generate() { yield 'a'; },
      makeLobby: (e) => { emitLobby = e as never; return { need: async () => [], admit: async () => {}, deny: () => {}, kick: async () => {} }; },
      makeHost: () => ({
        push() {}, end() {}, beginPatch() {}, newProgram() {},
        bind: () => (bindable ? 'host' : undefined), kick() {}, mute() {}, answerPoll() {}, program: '',
      }),
    });
    const knock = (id: string) => emitLobby({ t: 'tool.knock', toolId: id, capability: 'prices', displayName: `${id} · $0`, priceUsd: 0, p50Ms: 1 } as never);
    const admit = (id: string) => s.onEvent({ t: 'lobby.admitted', ts: 0, toolId: id } as BodyToBrain);
    return { out, knock, admit, lobbyLeave: (id: string, badge = 'done') => emitLobby({ t: 'tool.leave', toolId: id, badge } as never) };
  };

  it('привязанный инструмент после done не получает tool.leave', async () => {
    const b = mk(true);
    b.knock('t1'); await b.admit('t1');
    expect(b.out.some((m) => m.t === 'tool.bind')).toBe(false); // bind шлёт host; здесь он замокан
    b.lobbyLeave('t1');
    expect(b.out.filter((m) => m.t === 'tool.leave')).toEqual([]);
  });

  it('привязанный инструмент, заблокированный cap, получает tool.leave', async () => {
    const b = mk(true);
    b.knock('t1'); await b.admit('t1');
    b.lobbyLeave('t1', '$0.00 · blocked by cap');
    expect(b.out.filter((m) => m.t === 'tool.leave')).toMatchObject([{ toolId: 't1' }]);
  });

  it('второй впущенный без хоста уходит сразу после Admit, первый транзитный остаётся', async () => {
    const b = mk(false);
    b.knock('t1'); b.knock('t2');
    await b.admit('t1');
    expect(b.out.filter((m) => m.t === 'tool.leave')).toEqual([]);
    await b.admit('t2');
    expect(b.out.filter((m) => m.t === 'tool.leave')).toMatchObject([{ toolId: 't2' }]);
  });
});

describe('llmTokensLastAction на Switchboard', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('после запроса > 0 (usage провайдера), после Mute/Kick — 0', async () => {
    const log: BrainToBody[] = [];
    const fake = createFakeLlm();
    const llm: typeof fake = { stream: (r) => { r.onUsage?.(100); return fake.stream(r); } }; // фейк провайдера отдаёт usage
    const monid = createFakeMonid();
    const s = brainFor(llm, monid).create((m) => log.push(m));
    const send = (e: { t: BodyToBrain['t'] } & Record<string, unknown>) => s.onEvent({ ts: Date.now(), ...e } as BodyToBrain);
    const tokens = () => (log.filter((m) => m.t === 'tile.upsert' && m.tile.key === 'switchboard').at(-1) as
      { tile: { props: { llmTokensLastAction: number } } }).tile.props.llmTokensLastAction;
    void send({ t: 'chat.received', text: QUERY, from: 'human' });
    await settle();
    for (const k of log.filter((m) => m.t === 'tool.knock')) void send({ t: 'lobby.admitted', toolId: (k as { toolId: string }).toolId });
    await settle();
    expect(tokens()).toBeGreaterThan(0);
    const toggle = log.find((m) => m.t === 'tile.upsert' && m.tile.kind === 'FilterToggle') as { tile: { key: string } };
    void send({ t: 'tile.muted', key: toggle.tile.key, muted: true, by: 'human' });
    await settle();
    expect(tokens()).toBe(0);
  });
});

describe('AC-28: 🔥 и приватное сообщение плитке → action → запрос-патч', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const PROGRAM = (action: boolean) => `root = Call([verdict])\nverdict = VerdictBanner("Sony wins", "$40", "saved"${action ? ', "Find cheaper alternatives"' : ''})\n`;

  async function setup(action: boolean) {
    const log: BrainToBody[] = [];
    const queries: string[] = [];
    const s = createSession({
      emit: (m) => log.push(m),
      plan: async () => ({ mode: 'new', domain: 'compare', title: 't', needs: [] }),
      async *generate({ query }) { queries.push(query); yield PROGRAM(action); },
      makeLobby: () => ({ need: async () => null, admit: async () => {}, deny: () => {}, kick: async () => {} }),
      makeHost: (o) => createHost({ library, ...o }),
    });
    const send = (e: { t: BodyToBrain['t'] } & Record<string, unknown>) => s.onEvent({ ts: Date.now(), ...e } as BodyToBrain);
    void send({ t: 'chat.received', text: 'Сравни', from: 'h' });
    await settle();
    const verdict = log.find((m) => m.t === 'tile.upsert' && m.tile.kind === 'VerdictBanner');
    const key = verdict && verdict.t === 'tile.upsert' ? verdict.tile.key : '';
    return { queries, send, key };
  }

  it('🔥 при VerdictBanner с action → generate(query = action)', async () => {
    const { queries, send } = await setup(true);
    void send({ t: 'reaction', emoji: '🔥', from: 'h' });
    await settle();
    expect(queries).toEqual(['Сравни', 'Find cheaper alternatives']);
  });

  it('🔥 без action и 👏 → generate не вызван', async () => {
    const none = await setup(false);
    void none.send({ t: 'reaction', emoji: '🔥', from: 'h' });
    await settle();
    expect(none.queries).toEqual(['Сравни']);
    const clap = await setup(true);
    void clap.send({ t: 'reaction', emoji: '👏', from: 'h' });
    await settle();
    expect(clap.queries).toEqual(['Сравни']);
  });

  it('приватное сообщение плитке: с action → generate; «on» без action → нет', async () => {
    const a = await setup(true);
    void a.send({ t: 'chat.received', text: 'что угодно', from: 'h', toKey: a.key });
    await settle();
    expect(a.queries).toEqual(['Сравни', 'Find cheaper alternatives']);
    const b = await setup(false);
    void b.send({ t: 'chat.received', text: 'on', from: 'h', toKey: b.key });
    await settle();
    expect(b.queries).toEqual(['Сравни']);
  });
});
