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

it('сессия кончилась (TTL): движок убивается только после grace — боты успевают выйти из MUC', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval'] });
  const t = await setup({ grace: 3000 });
  expect((await t.post()).status).toBe(200);
  t.live.delete('s1'); // sessions.ts закончил по TTL
  vi.advanceTimersByTime(2000);
  expect(t.ends).toEqual(['s1:gone']);
  expect(t.killed).toEqual([]);
  vi.advanceTimersByTime(3000);
  expect(t.killed).toEqual(['s1']);
});

it('engine.ready не пришёл за readyMs — 502, сессия закрыта, движок убит', async () => {
  const t = await setup({ neverReady: true, readyMs: 30 });
  expect((await t.post()).status).toBe(502);
  expect(t.ends).toEqual(['s1:spawn failed']);
  expect(t.killed).toEqual(['s1']);
});

it('сбой старта не съедает лимит IP: после 502 следующий POST не 429', async () => {
  const t = await setup({ neverReady: true, readyMs: 30, ipPerHour: 1 });
  expect((await t.post()).status).toBe(502);
  expect((await t.post()).status).toBe(502);
});

it('страница различает 429 (лимит, без автоповтора) и 503 (занято, ретрай)', () => {
  expect(PAGE).toContain('Limit: too many calls per hour');
  expect(PAGE).toMatch(/status === 429\) \{[^}]*return;/);
  expect(PAGE).toContain('All rooms are busy');
});

it('страница ходит на относительный api/sessions (прод под /callgrid/)', () => {
  expect(PAGE).toContain("fetch('api/sessions'");
  expect(PAGE).not.toMatch(/fetch\(\s*['"`]\//);
});

it('TRUST_PROXY: лимит IP считается по X-Forwarded-For; без опции заголовок игнорируется', async () => {
  const t = await setup({ max: 9, trustProxy: true });
  for (let i = 0; i < 3; i++) expect((await t.post({ 'x-forwarded-for': '1.1.1.1' })).status).toBe(200);
  expect((await t.post({ 'x-forwarded-for': '1.1.1.1' })).status).toBe(429);
  expect((await t.post({ 'x-forwarded-for': '2.2.2.2, 10.0.0.1' })).status).toBe(200);
});

it('без trustProxy подделка X-Forwarded-For не обходит лимит', async () => {
  const t = await setup({ max: 9 });
  for (let i = 0; i < 3; i++) expect((await t.post({ 'x-forwarded-for': `9.9.9.${i}` })).status).toBe(200);
  expect((await t.post({ 'x-forwarded-for': '9.9.9.9' })).status).toBe(429);
});

it('сбой старта не затирает параллельную удачную попытку того же IP', async () => {
  const t = await setup({ failFirst: true, readyMs: 100, ipPerHour: 2 });
  const [a, b] = await Promise.all([t.post(), t.post()]);
  expect([a.status, b.status].sort()).toEqual([200, 502]); // порядок параллельных запросов не гарантирован
  expect((await t.post()).status).toBe(200);
  expect((await t.post()).status).toBe(429);
});
