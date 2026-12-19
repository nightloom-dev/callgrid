import { afterEach, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { EngineHost, SessionHandle, Sessions } from '../../src/contracts/index.ts';
import { createJitsiAuth, createLauncher } from '../../src/modules/launcher/index.ts';
import { PAGE } from '../../src/modules/launcher/page.ts';

let srv: Server | undefined;
let stopLauncher: (() => void) | undefined;
afterEach(() => { srv?.close(); stopLauncher?.(); vi.useRealTimers(); });

async function setup(o: { max?: number; ttlMs?: number; readyMs?: number; ipPerHour?: number; neverReady?: boolean } = {}) {
  const live = new Map<string, SessionHandle>();
  const ends: string[] = [];
  const spawned: string[] = [];
  const killed: string[] = [];
  let n = 0;
  const sessions: Sessions = {
    create() {
      const id = `s${++n}`;
      const h: SessionHandle = { id, room: `cg-abc${n}`, engineToken: 't', ready: o.neverReady ? new Promise(() => {}) : Promise.resolve() };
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
    engineUrl: () => 'http://localhost:1', maxSessions: o.max ?? 2, ttlMs: o.ttlMs ?? 600_000, readyMs: o.readyMs, ipPerHour: o.ipPerHour,
  });
  stopLauncher = l.dispose;
  srv = createServer((req, res) => { if (!l.handle(req, res)) res.writeHead(404).end(); });
  await new Promise<void>((r) => srv!.listen(0, r));
  const base = `http://localhost:${(srv.address() as { port: number }).port}`;
  const post = () => fetch(`${base}/api/sessions`, { method: 'POST' });
  return { base, post, live, ends, spawned, killed };
}

it('GET / — страница без запрещённых слов (AC-3)', async () => {
  const { base } = await setup();
  const r = await fetch(base);
  expect(r.status).toBe(200);
  const html = await r.text();
  expect(html).toContain('Start my call');
  expect(PAGE).not.toMatch(/meeting|assistant|copilot/i);
});

it('POST /api/sessions — url Jitsi с JWT человека, движок запущен с токеном', async () => {
  const t = await setup();
  const r = await t.post();
  const { url } = await r.json() as { url: string };
  expect(url).toMatch(/^https:\/\/j\.test\/cg-abc1\?jwt=[\w-]+\.[\w-]+\.[\w-]+#config\.prejoinConfig\.enabled=false$/);
  expect(t.spawned).toEqual(['http://localhost:1/engine.html?session=s1&token=t']);
});

it('лимит MAX_SESSIONS: третья — 503 с retryAfter; слот освобождается после конца сессии', async () => {
  const t = await setup({ max: 2, ipPerHour: 99 });
  expect((await t.post()).status).toBe(200);
  expect((await t.post()).status).toBe(200);
  const r = await t.post();
  expect(r.status).toBe(503);
  expect((await r.json() as { retryAfter: number }).retryAfter).toBeGreaterThan(0);
  t.live.delete('s1'); // brain завершил сессию
  expect((await t.post()).status).toBe(200);
  expect(t.killed).toContain('s1'); // движок убран
});

it('лимит IP: 4-й за час — 429', async () => {
  const t = await setup({ max: 9 });
  for (let i = 0; i < 3; i++) expect((await t.post()).status).toBe(200);
  expect((await t.post()).status).toBe(429);
});

it('TTL завершает сессию и убивает движок', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  const t = await setup({ ttlMs: 1000 });
  expect((await t.post()).status).toBe(200);
  vi.advanceTimersByTime(1000);
  expect(t.ends).toEqual(['s1:ttl']);
  expect(t.killed).toEqual(['s1']);
});

it('engine.ready не пришёл за readyMs — 502, сессия закрыта, движок убит', async () => {
  const t = await setup({ neverReady: true, readyMs: 30 });
  expect((await t.post()).status).toBe(502);
  expect(t.ends).toEqual(['s1:spawn failed']);
  expect(t.killed).toEqual(['s1']);
});
