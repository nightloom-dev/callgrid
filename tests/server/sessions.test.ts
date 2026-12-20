import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseBodyToBrain } from '../../src/contracts/index.ts';
import type { BodyToBrain, BrainToBody } from '../../src/contracts/index.ts';
import { createSession } from '../../src/modules/brain/session.ts';
import { createSessions } from '../../src/modules/server/sessions.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const setup = (max = 2) => {
  const sent: [string, BrainToBody][] = [];
  const s = createSessions({ makeBrain: () => ({ onEvent: async () => {} }), send: (id, m) => (sent.push([id, m]), true), max, ttlMs: 600_000 });
  return { s, sent };
};

it('create/get/end, лимит и auth', () => {
  const { s, sent } = setup();
  const a = s.create({ ip: '1' });
  s.create({ ip: '2' });
  expect(a.room).toMatch(/^cg-[0-9a-f]{6}$/);
  expect(() => s.create({ ip: '3' })).toThrow('limit');
  expect(s.get(a.id)).toBe(a);
  expect(s.auth(a.id, a.engineToken)).toBe(true);
  expect(s.auth(a.id, 'bad')).toBe(false);
  s.end(a.id, 'bye');
  expect(sent.at(-1)).toMatchObject([a.id, { t: 'session.end', reason: 'bye' }]);
  expect(s.get(a.id)).toBeUndefined();
  expect(() => s.create({ ip: '3' })).not.toThrow(); // слот освободился
});

it('ready резолвится на engine.ready; TTL завершает сессию', async () => {
  const { s, sent } = setup();
  const h = s.create({ ip: '1' });
  let ready = false;
  void h.ready.then(() => { ready = true; });
  s.onEvent(h.id, { t: 'engine.ready', ts: 1, sessionId: h.id });
  await vi.advanceTimersByTimeAsync(0);
  expect(ready).toBe(true);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(sent.at(-1)![1]).toMatchObject({ t: 'session.end', reason: 'ttl' });
  expect(s.get(h.id)).toBeUndefined();
});

it('session.end от brain закрывает запись', () => {
  const sent: BrainToBody[] = [];
  const s = createSessions({ makeBrain: (emit) => ({ onEvent: async () => emit({ t: 'session.end', ts: 1, reason: 'x' }) }), send: (_i, m) => (sent.push(m), true), max: 1, ttlMs: 1e6 });
  const h = s.create({ ip: '1' });
  s.onEvent(h.id, { t: 'metrics', ts: 1, fps: 1 });
  expect(s.get(h.id)).toBeUndefined();
});

// каждое событие events.jsonl разбирается и доходит до обработчика §5.8 без исключений
it('events.jsonl: события дают действия §5.8', async () => {
  const out: BrainToBody[] = [];
  const calls: string[] = [];
  const stub = (n: string) => (...a: unknown[]) => { calls.push(`${n}:${a.join(',')}`); };
  const sess = createSession({
    emit: (m) => out.push(m), plan: async () => null, generate: async function* () {},
    makeLobby: () => ({ need: async () => null, admit: async () => stub('admit')(), deny: stub('deny'), kick: async () => stub('kick')() }) as never,
    makeHost: () => ({ push() {}, bind: () => undefined, end() {}, beginPatch() {}, newProgram() {}, kick: stub('hostKick'), mute: stub('mute'), answerPoll: stub('poll'), program: '' }),
    setZeroOnly: (on) => calls.push(`zero:${on}`),
  });
  const rows = readFileSync(new URL('../../src/contracts/fixtures/events.jsonl', import.meta.url), 'utf8').split('\n').filter(Boolean);
  for (const l of rows) {
    const p = parseBodyToBrain((JSON.parse(l) as { msg: unknown }).msg);
    expect(p.ok).toBe(true);
    await sess.onEvent((p as { msg: BodyToBrain }).msg);
  }
  expect(calls).toEqual(expect.arrayContaining(['deny:reviewpro-1,false', 'admit:', 'kick:', 'poll:vibe_poll,Nightlife', 'zero:true', 'hostKick:airpods', 'mute:reddit_toggle,true']));
  expect(out.filter((m) => m.t === 'speak.stop')).toHaveLength(1);
  expect(out.some((m) => m.t === 'session.end')).toBe(false); // таймер ещё не истёк
  await vi.advanceTimersByTimeAsync(60_000);
  expect(out.at(-1)).toMatchObject({ t: 'session.end', reason: 'human left' });
});

it('Kick Switchboard → через 2 с реплика в чат; human.joined отменяет конец', async () => {
  const out: BrainToBody[] = [];
  const sess = createSession({
    emit: (m) => out.push(m), plan: async () => null, generate: async function* () {},
    makeLobby: () => ({}) as never,
    makeHost: () => ({ push() {}, bind: () => undefined, end() {}, beginPatch() {}, newProgram() {}, kick() {}, mute() {}, answerPoll() {}, program: '' }),
  });
  const h = { participantId: 'p', name: 'A', moderator: true };
  await sess.onEvent({ t: 'tile.kicked', ts: 1, key: 'switchboard', by: 'A' });
  await vi.advanceTimersByTimeAsync(2000);
  expect(out.at(-1)).toMatchObject({ t: 'chat.send', text: 'the accountant always comes back' });
  await sess.onEvent({ t: 'human.joined', ts: 1, ...h });
  await sess.onEvent({ t: 'human.left', ts: 2, ...h });
  await vi.advanceTimersByTimeAsync(30_000);
  await sess.onEvent({ t: 'human.joined', ts: 3, ...h });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(out.some((m) => m.t === 'session.end')).toBe(false);
});

it('end вызывает brain.dispose; отказ onEvent не даёт unhandled rejection', async () => {
  const dispose = vi.fn();
  const err = vi.spyOn(console, 'error').mockImplementation(() => {});
  const s = createSessions({ makeBrain: () => ({ onEvent: async () => { throw new Error('boom'); }, dispose }), send: () => true, max: 1, ttlMs: 1e6 });
  const h = s.create({ ip: '1' });
  s.onEvent(h.id, { t: 'metrics', ts: 1, fps: 1 });
  await vi.advanceTimersByTimeAsync(0);
  expect(err).toHaveBeenCalled();
  s.end(h.id, 'bye');
  expect(dispose).toHaveBeenCalledOnce();
  err.mockRestore();
});

it('dispose останавливает таймер human.left брейна', async () => {
  const out: BrainToBody[] = [];
  const sess = createSession({
    emit: (m) => out.push(m), plan: async () => null, generate: async function* () {}, humanGoneMs: 1000,
    makeLobby: () => ({ need: async () => null, admit: async () => {}, deny() {}, kick: async () => {} }) as never,
    makeHost: () => ({ emit() {}, newProgram() {}, beginPatch() {}, push() {}, end() {}, mute() {}, kick() {}, answerPoll() {}, program: '' }) as never,
  });
  await sess.onEvent({ t: 'human.joined', ts: 1, participantId: 'p', name: 'A', moderator: true } as BodyToBrain);
  await sess.onEvent({ t: 'human.left', ts: 2, participantId: 'p', name: 'A', moderator: true } as BodyToBrain);
  sess.dispose();
  await vi.advanceTimersByTimeAsync(5000);
  expect(out).toEqual([]);
});

it('повторный human.left не оставляет старый таймер: join снимает конец', async () => {
  const out: BrainToBody[] = [];
  const sess = createSession({
    emit: (m) => out.push(m), plan: async () => null, generate: async function* () {},
    makeLobby: () => ({}) as never,
    makeHost: () => ({ push() {}, bind: () => undefined, end() {}, beginPatch() {}, newProgram() {}, kick() {}, mute() {}, answerPoll() {}, program: '' }),
  });
  const h = { participantId: 'p', name: 'A', moderator: true };
  await sess.onEvent({ t: 'human.left', ts: 1, ...h });
  await vi.advanceTimersByTimeAsync(30_000);
  await sess.onEvent({ t: 'human.left', ts: 2, ...h });
  await sess.onEvent({ t: 'human.joined', ts: 3, ...h });
  await vi.advanceTimersByTimeAsync(120_000);
  expect(out.some((m) => m.t === 'session.end')).toBe(false);
});

it('нет дедлока старта: engine.ready ждёт плитку оператора, а плитка уходит на connect, до engine.ready', async () => {
  const sent: BrainToBody[] = [];
  let id = '';
  // движок с join: engine.ready только после того, как бот оператора вошёл по tile.upsert role=operator
  const send = (_i: string, m: BrainToBody) => {
    sent.push(m);
    if (m.t === 'tile.upsert' && m.tile.role === 'operator') s.onEvent(id, { t: 'engine.ready', ts: 1, sessionId: id });
    return true;
  };
  const s = createSessions({
    makeBrain: (emit) => createSession({
      emit, plan: async () => null, generate: async function* () {},
      makeLobby: () => ({}) as never,
      makeHost: () => ({ push() {}, bind: () => undefined, end() {}, beginPatch() {}, newProgram() {}, kick() {}, mute() {}, answerPoll() {}, program: '' }),
    }),
    send, max: 1, ttlMs: 600_000,
  });
  const h = s.create({ ip: '1' });
  id = h.id;
  let ready = false;
  void h.ready.then(() => { ready = true; });
  s.connect(id);
  await vi.advanceTimersByTimeAsync(0);
  expect(sent.find((m) => m.t === 'tile.upsert')).toMatchObject({ tile: { key: 'switchboard', role: 'operator' } });
  expect(ready).toBe(true);
});
