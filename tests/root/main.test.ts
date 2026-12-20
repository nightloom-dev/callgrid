import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Hub } from '../../src/modules/server/server.ts';
import type { BodyToBrain, BrainToBody } from '../../src/contracts/index.ts';
import { createFakeLlm } from '../../src/modules/llm/fake.ts';
import { createFakeMonid } from '../../src/modules/monid/fake.ts';
import { brainFor, wire } from '../../src/main.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const fakes = ['--fake-llm', '--fake-monid'];
const hub = { port: 1234, send: () => true } as unknown as Hub;

it('onStart creates a session at startup, MAX_SESSIONS from env', () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const w = wire(fakes, { MAX_SESSIONS: '1' }, () => hub);
  w.onStart(hub);
  const m = /session=(\w+)&token=(\w+)/.exec(String(log.mock.calls[0]?.[0]));
  expect(m).not.toBeNull();
  expect(w.auth(m![1]!, m![2]!)).toBe(true);
  expect(String(log.mock.calls[1]?.[0])).toContain('jwt=');
  expect(() => w.onStart(hub)).toThrow('limit');
});

it('production: default or empty JWT_APP_SECRET is rejected', () => {
  const prod = { NODE_ENV: 'production' };
  expect(() => wire([], prod, () => hub)).toThrow('JWT_APP_SECRET');
  expect(() => wire([], { ...prod, JWT_APP_SECRET: 'change-me' }, () => hub)).toThrow('JWT_APP_SECRET');
});

it('outside production the default secret is allowed', () => {
  expect(() => wire(fakes, {}, () => hub)).not.toThrow();
});

const QUERY = 'Compare Sony WH-1000XM5, AirPods Max and Bose QC Ultra';
const body = (env: NodeJS.ProcessEnv, ttsCostUsd?: number) => {
  const log: BrainToBody[] = [];
  const monid = createFakeMonid();
  const real = monid.run.bind(monid);
  const tts = vi.spyOn(monid, 'run').mockImplementation(async (r) => {
    const out = await real(r);
    return ttsCostUsd !== undefined && r.provider === 'stepfun' ? { ...out, costUsd: ttsCostUsd } : out;
  });
  const s = brainFor(createFakeLlm(), monid, env).create((m) => log.push(m));
  const send = (e: Record<string, unknown>) => s.onEvent({ ts: Date.now(), ...e } as BodyToBrain);
  return { log, send, tts };
};
const chat = (text: string) => ({ t: 'chat.received', text, from: 'human' });

it('MAX_PROMPTS_PER_SESSION from env: an extra request → session.end limit', async () => {
  const b = body({ MAX_PROMPTS_PER_SESSION: '1' });
  void b.send(chat(QUERY));
  await vi.advanceTimersByTimeAsync(9000);
  void b.send(chat(QUERY));
  await vi.advanceTimersByTimeAsync(500);
  expect(b.log.some((m) => m.t === 'session.end' && m.reason === 'limit')).toBe(true);
});

it('MAX_LLM_CALLS_PER_SESSION=0: no LLM call, chat "Something went wrong"', async () => {
  const b = body({ MAX_LLM_CALLS_PER_SESSION: '0' });
  void b.send(chat(QUERY));
  await vi.advanceTimersByTimeAsync(500);
  expect(b.log.some((m) => m.t === 'chat.send' && m.text.includes('Something went wrong'))).toBe(true);
  expect(b.log.some((m) => m.t === 'tool.knock')).toBe(false);
});

it('Mute Switchboard → $0-only: the FilterToggle line has no TTS and no speak', async () => {
  const b = body({});
  await b.send({ t: 'tile.muted', key: 'switchboard', muted: true });
  void b.send(chat(QUERY));
  await vi.advanceTimersByTimeAsync(500);
  for (const k of b.log.filter((m) => m.t === 'tool.knock')) void b.send({ t: 'lobby.admitted', toolId: (k as { toolId: string }).toolId });
  await vi.advanceTimersByTimeAsync(2000);
  expect(b.log.some((m) => m.t === 'tile.upsert' && m.tile.kind === 'FilterToggle')).toBe(true);
  expect(b.log.some((m) => m.t === 'speak')).toBe(false);
  expect(b.tts.mock.calls.some(([r]) => r.provider === 'stepfun')).toBe(false);
});

const ttsRows = (log: BrainToBody[]) => {
  const sb = log.filter((m) => m.t === 'tile.upsert' && m.tile.key === 'switchboard').at(-1);
  return ((sb as { tile: { props: { rows: { capability: string; costUsd?: number }[] } } }).tile.props.rows).filter((r) => r.capability === 'tts');
};
const admitAll = async (b: ReturnType<typeof body>) => {
  void b.send(chat(QUERY));
  await vi.advanceTimersByTimeAsync(500);
  for (const k of b.log.filter((m) => m.t === 'tool.knock')) void b.send({ t: 'lobby.admitted', toolId: (k as { toolId: string }).toolId });
  await vi.advanceTimersByTimeAsync(2000);
};

it('paid: TTS is a separate ledger row on Switchboard with costUsd', async () => {
  const b = body({});
  await admitAll(b);
  const rows = ttsRows(b.log);
  expect(rows).toHaveLength(1);
  expect(rows[0]!.costUsd).toBeGreaterThan(0);
});

it('$0-only: no TTS row in the ledger', async () => {
  const b = body({});
  await b.send({ t: 'tile.muted', key: 'switchboard', muted: true });
  await admitAll(b);
  expect(ttsRows(b.log)).toEqual([]);
});

/** Drives a request up to FilterToggle (admits every capability); returns the TTS runs and spentUsd from the last Switchboard tile. */
async function toFilterToggle(env: NodeJS.ProcessEnv, tts = true, ttsCostUsd?: number) {
  const b = body(env, ttsCostUsd);
  void b.send(chat(QUERY));
  await vi.advanceTimersByTimeAsync(500);
  for (const k of b.log.filter((m) => m.t === 'tool.knock')) void b.send({ t: 'lobby.admitted', toolId: (k as { toolId: string }).toolId });
  await vi.advanceTimersByTimeAsync(9000);
  if (tts) await vi.waitFor(() => expect(b.log.some((m) => m.t === 'speak')).toBe(true)); // the TTS run and the audio download are done
  void b.send(chat(QUERY)); // a repeat request re-sends Switchboard with the current spentUsd
  await vi.advanceTimersByTimeAsync(500);
  const boards = b.log.filter((m) => m.t === 'tile.upsert' && m.tile.kind === 'MonidSwitchboard');
  const spent = boards.map((m) => (m as { tile: { props: { spentUsd: number } } }).tile.props.spentUsd);
  return { ...b, ttsRuns: b.tts.mock.calls.filter(([r]) => r.provider === 'stepfun').length, spent };
}

it('the TTS price is counted in spend: spentUsd on Switchboard grows after FilterToggle in paid', async () => {
  const r = await toFilterToggle({}, true, 0.005); // actual TTS 0.005 is well above the lobby runs (≈0.0014)
  expect(r.ttsRuns).toBeGreaterThan(0);
  expect(r.spent.at(-1)).toBeGreaterThanOrEqual(0.005);
});

it('TTS goes through canSpend: with the cap used up the line is a subtitle, no TTS run', async () => {
  const r = await toFilterToggle({ SESSION_CAP_USD: '0.00125' }, false);
  expect(r.log.some((m) => m.t === 'tile.upsert' && m.tile.kind === 'FilterToggle')).toBe(true);
  expect(r.ttsRuns).toBe(0);
  expect(r.log.some((m) => m.t === 'speak')).toBe(false);
});
