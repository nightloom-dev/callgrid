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

it('create/get/end, limit and auth', () => {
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
  expect(() => s.create({ ip: '3' })).not.toThrow(); // the slot is free again
});

it('ready resolves on engine.ready; TTL ends the session', async () => {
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

it('session.end from brain closes the record', () => {
  const sent: BrainToBody[] = [];
  const s = createSessions({ makeBrain: (emit) => ({ onEvent: async () => emit({ t: 'session.end', ts: 1, reason: 'x' }) }), send: (_i, m) => (sent.push(m), true), max: 1, ttlMs: 1e6 });
  const h = s.create({ ip: '1' });
  s.onEvent(h.id, { t: 'metrics', ts: 1, fps: 1 });
  expect(s.get(h.id)).toBeUndefined();
});

// every events.jsonl event parses and reaches the session event handler without exceptions
it('events.jsonl: events produce session actions', async () => {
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
  expect(out.some((m) => m.t === 'session.end')).toBe(false); // the timer has not expired yet
  await vi.advanceTimersByTimeAsync(60_000);
  expect(out.at(-1)).toMatchObject({ t: 'session.end', reason: 'human left' });
});

it('Kick Switchboard → a chat line after 2 s; human.joined cancels the end', async () => {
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

it('end calls brain.dispose; a rejected onEvent causes no unhandled rejection', async () => {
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

it('dispose stops the brain human.left timer', async () => {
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

it('a repeat human.left leaves no stale timer: join cancels the end', async () => {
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

it('no startup deadlock: engine.ready waits for the operator tile, and the tile goes out on connect, before engine.ready', async () => {
  const sent: BrainToBody[] = [];
  let id = '';
  // engine with join: engine.ready only after the operator bot joined on tile.upsert role=operator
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
