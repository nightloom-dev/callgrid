import { afterEach, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { EngineHost, SessionHandle, Sessions } from '../../src/contracts/index.ts';
import { createJitsiAuth, createLauncher } from '../../src/modules/launcher/index.ts';
import { PAGE } from '../../src/modules/launcher/page.ts';

let srv: Server | undefined;
let stopLauncher: (() => void) | undefined;
afterEach(() => { srv?.close(); stopLauncher?.(); vi.useRealTimers(); });

async function setup(o: { max?: number; readyMs?: number; ipPerHour?: number; neverReady?: boolean; failFirst?: boolean; trustProxy?: boolean; grace?: number } = {}) {
  const live = new Map<string, SessionHandle>();
  const ends: string[] = [];
  const spawned: string[] = [];
  const killed: string[] = [];
  let n = 0;
  const sessions: Sessions = {
    create() {
      const id = `s${++n}`;
      const h: SessionHandle = { id, room: `cg-abc${n}`, engineToken: 't', ready: o.neverReady || (o.failFirst && n === 1) ? new Promise(() => {}) : Promise.resolve() };
      live.set(id, h);
      return h;
    },
    get: (id) => live.get(id),
    end(id, reason) { ends.push(`${id}:${reason}`); live.delete(id); },
  };
  const host: EngineHost = {
    async spawn(id, url) { spawned.push(url); void id; },
    async kill(id) { killed.push(id); },
    capacity: () => 9,
  };
  const l = createLauncher({
    sessions, host, auth: createJitsiAuth({ appId: 'app', secret: 's', domain: 'j.test' }), jitsiUrl: 'https://j.test/',
    engineUrl: () => 'http://localhost:1', maxSessions: o.max ?? 2, readyMs: o.readyMs, ipPerHour: o.ipPerHour, trustProxy: o.trustProxy, killGraceMs: o.grace ?? 0,
  });
  stopLauncher = l.dispose;
  srv = createServer((req, res) => { if (!l.handle(req, res)) res.writeHead(404).end(); });
  await new Promise<void>((r) => srv!.listen(0, r));
  const base = `http://localhost:${(srv.address() as { port: number }).port}`;
  const post = (headers?: Record<string, string>) => fetch(`${base}/api/sessions`, { method: 'POST', headers });
  return { base, post, live, ends, spawned, killed };
}

it('GET / serves a page without forbidden words (AC-3)', async () => {
  const { base } = await setup();
  const r = await fetch(base);
  expect(r.status).toBe(200);
  const html = await r.text();
  expect(html).toContain('Start my call');
  expect(PAGE).not.toMatch(/meeting|assistant|copilot/i);
});

it('POST /api/sessions returns a Jitsi url with the human JWT; the engine starts with a token', async () => {
  const t = await setup();
  const r = await t.post();
  const { url } = await r.json() as { url: string };
  expect(url).toMatch(/^https:\/\/j\.test\/cg-abc1\?jwt=[\w-]+\.[\w-]+\.[\w-]+#config\.prejoinConfig\.enabled=false$/);
  expect(t.spawned).toEqual(['http://localhost:1/engine.html?session=s1&token=t']);
});

it('MAX_SESSIONS limit: the third gets 503 with retryAfter; the slot frees up after the session ends', async () => {
  const t = await setup({ max: 2, ipPerHour: 99 });
  expect((await t.post()).status).toBe(200);
  expect((await t.post()).status).toBe(200);
  const r = await t.post();
  expect(r.status).toBe(503);
  expect((await r.json() as { retryAfter: number }).retryAfter).toBeGreaterThan(0);
  t.live.delete('s1'); // brain ended the session
  expect((await t.post()).status).toBe(200);
  expect(t.killed).toContain('s1'); // engine removed
});

it('IP limit: the 4th within an hour gets 429', async () => {
  const t = await setup({ max: 9 });
  for (let i = 0; i < 3; i++) expect((await t.post()).status).toBe(200);
  expect((await t.post()).status).toBe(429);
});

it('session ended (TTL): the engine is killed only after the grace period so bots can leave the MUC', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval'] });
  const t = await setup({ grace: 3000 });
  expect((await t.post()).status).toBe(200);
  t.live.delete('s1'); // sessions.ts ended it by TTL
  vi.advanceTimersByTime(2000);
  expect(t.ends).toEqual(['s1:gone']);
  expect(t.killed).toEqual([]);
  vi.advanceTimersByTime(3000);
  expect(t.killed).toEqual(['s1']);
});

it('engine.ready did not arrive within readyMs: 502, session closed, engine killed', async () => {
  const t = await setup({ neverReady: true, readyMs: 30 });
  expect((await t.post()).status).toBe(502);
  expect(t.ends).toEqual(['s1:spawn failed']);
  expect(t.killed).toEqual(['s1']);
});

it('a failed start does not use up the IP limit: after a 502 the next POST is not 429', async () => {
  const t = await setup({ neverReady: true, readyMs: 30, ipPerHour: 1 });
  expect((await t.post()).status).toBe(502);
  expect((await t.post()).status).toBe(502);
});

it('the page tells 429 (limit, no auto-retry) from 503 (busy, retry)', () => {
  expect(PAGE).toContain('Limit: too many calls per hour');
  expect(PAGE).toMatch(/status === 429\) \{[^}]*return;/);
  expect(PAGE).toContain('All rooms are busy');
});

it('the page calls the relative api/sessions (prod is under /callgrid/)', () => {
  expect(PAGE).toContain("fetch('api/sessions'");
  expect(PAGE).not.toMatch(/fetch\(\s*['"`]\//);
});

it('TRUST_PROXY: the IP limit uses X-Forwarded-For; without the option the header is ignored', async () => {
  const t = await setup({ max: 9, trustProxy: true });
  for (let i = 0; i < 3; i++) expect((await t.post({ 'x-forwarded-for': '1.1.1.1' })).status).toBe(200);
  expect((await t.post({ 'x-forwarded-for': '1.1.1.1' })).status).toBe(429);
  expect((await t.post({ 'x-forwarded-for': '2.2.2.2, 10.0.0.1' })).status).toBe(200);
});

it('without trustProxy a forged X-Forwarded-For does not bypass the limit', async () => {
  const t = await setup({ max: 9 });
  for (let i = 0; i < 3; i++) expect((await t.post({ 'x-forwarded-for': `9.9.9.${i}` })).status).toBe(200);
  expect((await t.post({ 'x-forwarded-for': '9.9.9.9' })).status).toBe(429);
});

it('a failed start does not erase a parallel successful attempt from the same IP', async () => {
  const t = await setup({ failFirst: true, readyMs: 100, ipPerHour: 2 });
  const [a, b] = await Promise.all([t.post(), t.post()]);
  expect([a.status, b.status].sort()).toEqual([200, 502]); // order of parallel requests is not guaranteed
  expect((await t.post()).status).toBe(200);
  expect((await t.post()).status).toBe(429);
});
