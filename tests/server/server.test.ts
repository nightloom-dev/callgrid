import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, type Socket } from 'node:net';
import { request } from 'node:http';
import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { parseBrainToBody } from '../../src/contracts/index.ts';
import { bootstrap } from '../../src/modules/server/bootstrap.ts';
import { parseReplay, startServer } from '../../src/modules/server/server.ts';
import type { Hub, ServerOpts } from '../../src/modules/server/server.ts';

const rows = parseReplay(readFileSync(new URL('../../src/contracts/fixtures/scenario-a.jsonl', import.meta.url), 'utf8'));
const root = mkdtempSync(join(tmpdir(), 'cg-'));
const dir = join(root, 'static');
mkdirSync(dir);
writeFileSync(join(root, 'secret.html'), 'SECRET');
writeFileSync(join(dir, 'engine.html'), '<html>engine</html>');
let hub: Hub;
let journal: string[];
let events: string[];

beforeEach(() => { journal = []; events = []; vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(async () => { await hub.close(); vi.useRealTimers(); });

const start = async (o: Partial<ServerOpts> = {}) => {
  hub = await startServer({ port: 0, staticDir: dir, journal: (l) => journal.push(l), onEvent: (_s, m) => events.push(m.t), ...o });
  return `localhost:${hub.port}`;
};
const open = (url: string) => new Promise<WebSocket>((res, rej) => {
  const ws = new WebSocket(url);
  ws.on('open', () => res(ws));
  ws.on('error', rej);
});
const flush = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); }; // vi.waitFor двигает фейковое время
const ready = '{"t":"engine.ready","ts":1,"sessionId":"s1"}';

it('replays fixture in order, each message at its `at` offset', async () => {
  const host = await start({ replay: rows });
  const ws = await open(`ws://${host}/ws?session=s1&token=x`);
  const got: string[] = [];
  ws.on('message', (d) => got.push(JSON.parse(d.toString()).t));
  ws.send(ready); // ответ в журнале = сервер уже завёл таймеры replay
  await flush();
  expect(journal).toHaveLength(1);
  let now = 0;
  for (const at of [...new Set(rows.map((r) => r.at))]) {
    if (at > 0) {
      await vi.advanceTimersByTimeAsync(at - 1 - now);
      await flush();
      expect(got).toHaveLength(rows.filter((r) => r.at < at).length);
      await vi.advanceTimersByTimeAsync(1);
    }
    if (at === 0) await vi.advanceTimersByTimeAsync(0);
    now = at;
    await flush();
    expect(got).toHaveLength(rows.filter((r) => r.at <= at).length);
  }
  expect(got).toEqual(rows.map((r) => (r.msg as { t: string }).t));
  expect(got).toContain('tile.upsert');
});

it('logs Body→Brain events to journal and passes valid ones on; keeps invalid ones in journal', async () => {
  const host = await start({ auth: (s, t) => s === 's1' && t === 'ok' });
  const ws = await open(`ws://${host}/ws?session=s1&token=ok`);
  ws.send(ready);
  ws.send('garbage');
  await flush();
  expect(journal).toHaveLength(2);
  expect(JSON.parse(journal[0]!)).toMatchObject({ session: 's1', msg: { t: 'engine.ready' } });
  expect(JSON.parse(journal[1]!)).toMatchObject({ session: 's1', error: 'not JSON', raw: 'garbage' });
  expect(events).toEqual(['engine.ready']);
  expect(hub.send('s1', { t: 'chat.send', ts: 1, text: 'hi' })).toBe(true);
  expect(hub.send('nope', { t: 'chat.send', ts: 1, text: 'hi' })).toBe(false);
});

it('rejects WS with bad token, and any WS without auth outside replay', async () => {
  const host = await start({ auth: () => false });
  await expect(open(`ws://${host}/ws?session=s1&token=bad`)).rejects.toThrow();
  await hub.close();
  const host2 = await start();
  await expect(open(`ws://${host2}/ws?session=s1&token=x`)).rejects.toThrow();
});

it('serves engine.html, 404 for unknown files and traversal', async () => {
  const host = await start();
  const r = await fetch(`http://${host}/`);
  expect(r.status).toBe(200);
  expect(await r.text()).toContain('engine');
  expect((await fetch(`http://${host}/nope.js`)).status).toBe(404);
  for (const path of ['/../secret.html', '/%2e%2e/secret.html', '/..%2fsecret.html', '/a/../../secret.html']) {
    const body = await new Promise<string>((res) => {
      request({ host: 'localhost', port: hub.port, path }, (r) => {
        let b = '';
        r.on('data', (c) => { b += c; }).on('end', () => res(`${r.statusCode} ${b}`));
      }).end();
    });
    expect(body, path).not.toContain('SECRET');
  }
});

it('answers 400 for a malformed URL instead of crashing', async () => {
  const host = await start();
  const r = await new Promise<number>((res) => {
    request({ host: 'localhost', port: hub.port, path: '/%' }, (x) => { x.resume(); res(x.statusCode ?? 0); }).end();
  });
  expect(r).toBe(400);
  expect((await fetch(`http://${host}/`)).status).toBe(200);
});

it('survives a protocol error on a client socket (unmasked frame)', async () => {
  const host = await start({ replay: [] });
  const sock: Socket = connect(hub.port, 'localhost');
  await new Promise<void>((res) => {
    sock.once('data', () => res());
    sock.write(`GET /ws?session=s1&token=x HTTP/1.1\r\nHost: ${host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n`
      + 'Sec-WebSocket-Key: ' + randomBytes(16).toString('base64') + '\r\nSec-WebSocket-Version: 13\r\n\r\n');
  });
  sock.write(Buffer.from([0x81, 0x02, 0x68, 0x69])); // клиентские кадры обязаны быть маскированы
  await flush();
  sock.destroy();
  expect((await fetch(`http://${host}/`)).status).toBe(200);
});

it('parseReplay rejects an invalid line', () => {
  expect(() => parseReplay('{"at":0,"msg":{"t":"x","ts":1}}')).toThrow(/line 1/);
});

it('onConnect: engine gets session.init with three JWTs first, then the Switchboard tile', async () => {
  const handle = { id: 's1', room: 'cg-abc', engineToken: 'ok', ready: Promise.resolve() };
  const auth = { mint: (room: string, role: string) => `${room}.${role}` };
  const host = await start({
    auth: (s, t) => s === 's1' && t === 'ok',
    onConnect: (s) => { for (const m of bootstrap(handle, auth, { domain: 'j.test', jitsiUrl: 'http://j.test/', capUsd: 0.03 })) hub.send(s, m); },
  });
  const got: { t: string; [k: string]: unknown }[] = [];
  const ws = new WebSocket(`ws://${host}/ws?session=s1&token=ok`); // слушатель до open: сообщения приходят вместе с апгрейдом
  ws.on('message', (d) => got.push(JSON.parse(d.toString())));
  await vi.waitFor(() => expect(got).toHaveLength(2));
  expect(got[0]).toMatchObject({ t: 'session.init', jitsi: { domain: 'j.test', room: 'cg-abc', libUrl: 'http://j.test/libs/lib-jitsi-meet.min.js' },
    tokens: { operator: 'cg-abc.operator', view: 'cg-abc.view', tool: 'cg-abc.tool' }, limits: { fps: 15, width: 640, height: 360 } });
  expect(got[1]).toMatchObject({ t: 'tile.upsert', tile: { key: 'switchboard', kind: 'MonidSwitchboard', role: 'operator', order: 0 } });
  for (const m of got) expect(parseBrainToBody(m).ok).toBe(true);
});
