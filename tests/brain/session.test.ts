// N4b: the whole session path on recordings (--fake-llm, --fake-monid) against a fake Body (message log + event feed).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BodyToBrain, BrainToBody } from '../../src/contracts/index.ts';
import { brainFor } from '../../src/main.ts';
import { createSession } from '../../src/modules/brain/session.ts';
import { createHost } from '../../src/modules/openui/host.ts';
import { library } from '../../src/modules/openui/library.ts';
import { createFakeLlm } from '../../src/modules/llm/fake.ts';
import { createFakeMonid } from '../../src/modules/monid/fake.ts';

const QUERY = 'Compare Sony WH-1000XM5, AirPods Max and Bose QC Ultra';

function fakeBody() {
  const log: BrainToBody[] = [];
  const monid = createFakeMonid();
  const run = monid.run.bind(monid);
  // a live run takes seconds (§9): the tool is still in the room when the stream yields its host tile (tool.bind)
  monid.run = async (...a) => { await new Promise((r) => setTimeout(r, 300)); return run(...a); };
  const session = brainFor(createFakeLlm(), monid).create((m) => log.push(m));
  const send = (e: { t: BodyToBrain['t'] } & Record<string, unknown>) => session.onEvent({ ts: Date.now(), ...e } as BodyToBrain);
  const of = <T extends BrainToBody['t']>(t: T) => log.filter((m): m is Extract<BrainToBody, { t: T }> => m.t === t);
  const tiles = () => of('tile.upsert').map((m) => m.tile);
  return { log, send, of, tiles };
}
/** Let the promise/timer chain run. */
const settle = () => vi.advanceTimersByTimeAsync(500);

describe('session on recordings', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('chat → knock with price → Admit → tiles as the stream goes → Mute and Kick without LLM', async () => {
    const b = fakeBody();
    void b.send({ t: 'chat.received', text: QUERY, from: 'human' });
    await settle();
    const knock = b.of('tool.knock');
    expect(knock.length).toBeGreaterThan(0);
    expect(knock[0]!.priceUsd).toBeGreaterThanOrEqual(0);
    expect(b.tiles().filter((t) => t.key !== 'switchboard')).toHaveLength(0); // the stream waits for Admit
    const status = () => (b.tiles().filter((t) => t.key === 'switchboard').at(-1)!.props as { status: string }).status;
    expect(status()).toMatch(/tools waiting in the lobby/);

    for (const k of knock) void b.send({ t: 'lobby.admitted', toolId: k.toolId }); // admit everyone: Mute needs the opinions sets
    await settle();
    const keys = new Set(b.tiles().map((t) => t.key));
    expect(keys.size).toBeGreaterThanOrEqual(3);
    expect(b.of('tool.status').some((m) => m.toolId === knock[0]!.toolId && m.state === 'running')).toBe(true);

    expect(b.of('tool.bind').length).toBeGreaterThan(0); // the Query host tile took in the tool
    const board = b.tiles().filter((t) => t.key === 'switchboard');
    expect(status()).toBe('ready'); // end of the request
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
    // bound tool: kicked carries key and toolId, so the tile leaves the program, not only the lobby
    const card2 = b.tiles().find((t) => t.kind === 'ComparisonCard' && t.key !== card.key)!;
    const m2 = b.log.length;
    void b.send({ t: 'tile.kicked', key: card2.key, toolId: 'done-tool', by: 'human' });
    await settle();
    expect(b.log.slice(m2).filter((x) => x.t === 'tile.remove')).toMatchObject([{ key: card2.key, reason: 'kicked' }]);
  });

  it('Mute Switchboard → $0-only: only free tools knock', async () => {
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

  it('unclear request → chat.send, no knocks', async () => {
    const b = fakeBody();
    void b.send({ t: 'chat.received', text: 'asdf ??? how much does silence weigh compared to borscht', from: 'human' });
    await settle();
    expect(b.of('chat.send')).toHaveLength(1);
    expect(b.of('tool.knock')).toHaveLength(0);
  });

  it('Deny: ledger denied, the stream starts once every knock is decided', async () => {
    const b = fakeBody();
    void b.send({ t: 'chat.received', text: QUERY, from: 'human' });
    await settle();
    for (const k of b.of('tool.knock')) void b.send({ t: 'lobby.denied', toolId: k.toolId, by: 'moderator' });
    await settle();
    expect(b.of('tool.status').some((m) => m.state === 'denied')).toBe(true);
  });

  it('denied without by is a join failure: failed and an alternative knocks; with by it is a Deny: no new knocks', async () => {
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

describe('lifecycle', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const chatEv = (text: string) => ({ t: 'chat.received' as const, text, from: 'human' });

  it('a second request during generating is not lost: "queued", then runs', async () => {
    const b = fakeBody();
    void b.send(chatEv(QUERY));
    await settle();
    void b.send({ t: 'lobby.admitted', toolId: b.of('tool.knock')[0]!.toolId });
    void b.send(chatEv('Compare Sony XM4 and Bose 700'));
    expect(b.of('chat.send').some((m) => m.text.startsWith('Queued'))).toBe(true);
    const n = b.of('tool.knock').length;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(b.of('tool.knock').length).toBeGreaterThan(n); // the second request reached the knocks
  });

  it('TTL is not in brain (server/sessions owns it): no session.end in 20 min, events keep flowing', async () => {
    const b = fakeBody();
    await vi.advanceTimersByTimeAsync(1_200_000);
    expect(b.of('session.end')).toHaveLength(0);
    void b.send(chatEv(QUERY));
    await settle();
    expect(b.of('tool.knock').length).toBeGreaterThan(0);
  });

  it('human left > 60 s → end; came back → no end', async () => {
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

describe('Switchboard tile: tool rows', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('Mute and unmute Switchboard change mode on the tile right away', async () => {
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

  it('engine.ready → operator tile; after a run, a tool/capability/state/priceUsd/costUsd/ms row', async () => {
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

describe('request limit', () => {
  const chatEv = (text: string) => ({ ts: 0, t: 'chat.received' as const, text, from: 'human' as const });
  const make = (extra: { maxRequests?: number }) => {
    const log: BrainToBody[] = [];
    const session = createSession({
      emit: (m) => log.push(m),
      plan: async () => ({ domain: 'other' }) as never, // request "not understood": counts toward the limit, no knocks
      generate: async function* () {},
      makeLobby: () => ({}) as never,
      makeHost: () => ({}) as never,
      ...extra,
    });
    return { log, session };
  };

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('a request over maxRequests → one session.end "limit"', async () => {
    const { log, session } = make({ maxRequests: 2 });
    for (const q of ['one', 'two']) { void session.onEvent(chatEv(q)); await settle(); }
    expect(log.filter((m) => m.t === 'session.end')).toEqual([]);
    void session.onEvent(chatEv('three'));
    await settle();
    expect(log.filter((m) => m.t === 'session.end')).toMatchObject([{ reason: 'limit' }]);
    void session.onEvent(chatEv('four'));
    await vi.advanceTimersByTimeAsync(600_001); // no second session.end
    expect(log.filter((m) => m.t === 'session.end')).toHaveLength(1);
  });

  it('brain does not end itself on time (TTL lives in server/sessions)', async () => {
    const { log } = make({});
    await vi.advanceTimersByTimeAsync(1_200_000);
    expect(log.filter((m) => m.t === 'session.end')).toEqual([]);
  });
});

describe('session end during generation', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('TTL in the middle of generate (server/sessions.ts calls dispose): host.push is not called anymore', async () => {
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
    s.dispose(); // server TTL (sessions.ts:23)
    release();
    await vi.advanceTimersByTimeAsync(10);
    expect(pushed).toEqual(['a']);
    expect(hostEnds).toBeLessThanOrEqual(1);
  });
});

describe('bound and transit tools (R-13, §5.7)', () => {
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

  it('a bound tool gets no tool.leave after done', async () => {
    const b = mk(true);
    b.knock('t1'); await b.admit('t1');
    expect(b.out.some((m) => m.t === 'tool.bind')).toBe(false); // host sends bind; it is mocked here
    b.lobbyLeave('t1');
    expect(b.out.filter((m) => m.t === 'tool.leave')).toEqual([]);
  });

  it('a bound tool blocked by the cap gets tool.leave', async () => {
    const b = mk(true);
    b.knock('t1'); await b.admit('t1');
    b.lobbyLeave('t1', '$0.00 · blocked by cap');
    expect(b.out.filter((m) => m.t === 'tool.leave')).toMatchObject([{ toolId: 't1' }]);
  });

  it('the second admitted tool without a host leaves right after Admit, the first transit one stays', async () => {
    const b = mk(false);
    b.knock('t1'); b.knock('t2');
    await b.admit('t1');
    expect(b.out.filter((m) => m.t === 'tool.leave')).toEqual([]);
    await b.admit('t2');
    expect(b.out.filter((m) => m.t === 'tool.leave')).toMatchObject([{ toolId: 't2' }]);
  });
});

describe('llmTokensLastAction on Switchboard', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('> 0 after a request (provider usage), 0 after Mute/Kick', async () => {
    const log: BrainToBody[] = [];
    const fake = createFakeLlm();
    const llm: typeof fake = { stream: (r) => { r.onUsage?.(100); return fake.stream(r); } }; // the fake provider reports usage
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

describe('AC-28: 🔥 and a private message to a tile → action → patch request', () => {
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
    void send({ t: 'chat.received', text: 'Compare', from: 'h' });
    await settle();
    const verdict = log.find((m) => m.t === 'tile.upsert' && m.tile.kind === 'VerdictBanner');
    const key = verdict && verdict.t === 'tile.upsert' ? verdict.tile.key : '';
    return { queries, send, key };
  }

  it('🔥 on a VerdictBanner with an action → generate(query = action)', async () => {
    const { queries, send } = await setup(true);
    void send({ t: 'reaction', emoji: '🔥', from: 'h' });
    await settle();
    expect(queries).toEqual(['Compare', 'Find cheaper alternatives']);
  });

  it('🔥 without an action and 👏 → generate is not called', async () => {
    const none = await setup(false);
    void none.send({ t: 'reaction', emoji: '🔥', from: 'h' });
    await settle();
    expect(none.queries).toEqual(['Compare']);
    const clap = await setup(true);
    void clap.send({ t: 'reaction', emoji: '👏', from: 'h' });
    await settle();
    expect(clap.queries).toEqual(['Compare']);
  });

  it('private message to a tile: with an action → generate; "on" without an action → no', async () => {
    const a = await setup(true);
    void a.send({ t: 'chat.received', text: 'anything', from: 'h', toKey: a.key });
    await settle();
    expect(a.queries).toEqual(['Compare', 'Find cheaper alternatives']);
    const b = await setup(false);
    void b.send({ t: 'chat.received', text: 'on', from: 'h', toKey: b.key });
    await settle();
    expect(b.queries).toEqual(['Compare']);
  });
});
