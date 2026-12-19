import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Hub } from '../../src/modules/server/server.ts';
import { wire } from '../../src/main.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const fakes = ['--fake-llm', '--fake-monid'];
const hub = { port: 1234, send: () => true } as unknown as Hub;

it('onStart создаёт сессию на старте, MAX_SESSIONS из env', () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const w = wire(fakes, { MAX_SESSIONS: '1' }, () => hub);
  w.onStart(hub);
  const m = /session=(\w+)&token=(\w+)/.exec(String(log.mock.calls[0]?.[0]));
  expect(m).not.toBeNull();
  expect(w.auth(m![1]!, m![2]!)).toBe(true);
  expect(String(log.mock.calls[1]?.[0])).toContain('jwt=');
  expect(() => w.onStart(hub)).toThrow('limit');
});

it('прод: JWT_APP_SECRET по умолчанию или пустой — отказ', () => {
  const prod = { NODE_ENV: 'production' };
  expect(() => wire([], prod, () => hub)).toThrow('JWT_APP_SECRET');
  expect(() => wire([], { ...prod, JWT_APP_SECRET: 'change-me' }, () => hub)).toThrow('JWT_APP_SECRET');
});

it('вне прода дефолтный секрет допустим', () => {
  expect(() => wire(fakes, {}, () => hub)).not.toThrow();
});
