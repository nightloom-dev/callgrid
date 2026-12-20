// src/engine.ts: connection pool, marking dead on CONNECTION_FAILED/DISCONNECTED and a fallback join when a pooled connection fails.
// Join modules are stubbed (no real Jitsi needed); this checks the wiring in engine.ts.
import { EventEmitter } from 'node:events';
import { beforeEach, expect, it, vi } from 'vitest';

type Opts = { prepare(i: unknown): Promise<void>; join(a: unknown): Promise<unknown> };
const h = vi.hoisted(() => ({ opts: undefined as unknown, open: vi.fn(), join: vi.fn() }));
vi.mock('../../src/modules/tiles/index.ts', () => ({ tileRenderers: {}, loadFonts: async () => undefined, startExit: () => undefined, forget: () => undefined }));
vi.mock('../../src/modules/engine/core.ts', () => ({ startEngine: (o: unknown) => { h.opts = o; } }));
vi.mock('../../src/modules/engine/load-script.ts', () => ({ loadScript: async () => undefined }));
vi.mock('../../src/modules/engine/jitsi-bot.ts', () => ({ wrapConference: (_J: unknown, conf: unknown) => conf }));
vi.mock('../../src/modules/engine/jitsi-join.ts', () => ({ openConnection: h.open, joinAsCanvasBot: h.join, knockAsTool: vi.fn() }));

const init = { jitsi: { libUrl: 'http://j/lib.js', room: 'r' }, tokens: { view: 'v', operator: 'o', tool: 't' } };
const spec = { role: 'view', displayName: 'Bot' };
const mkConn = () => Object.assign(new EventEmitter(), { addEventListener: undefined as unknown, disconnect: vi.fn() });
let conns: ReturnType<typeof mkConn>[];

beforeEach(async () => {
  vi.resetModules();
  conns = [];
  h.open.mockReset().mockImplementation(async () => {
    const c = mkConn(); c.addEventListener = c.on.bind(c); conns.push(c); return c;
  });
  h.join.mockReset().mockImplementation(async (a: { conn?: Promise<unknown> }) => ({ conf: { fresh: !a.conn }, conn: await a.conn }));
  vi.stubGlobal('location', { search: '?session=s&token=t', protocol: 'http:', host: 'h' });
  vi.stubGlobal('document', { body: { appendChild: (e: unknown) => e }, createElement: () => ({ style: {} }) });
  vi.stubGlobal('JitsiMeetJS', { events: { connection: { CONNECTION_FAILED: 'cf', CONNECTION_DISCONNECTED: 'cd' } } });
  await import('../../src/engine.ts');
  await (h.opts as Opts).prepare(init);
});
const join = () => (h.opts as Opts).join({ init, spec, canvas: {} });

it.each(['cf', 'cd'])('a connection that died while idle (%s) is skipped and closed', async (event) => {
  conns[0]!.emit(event);
  await join();
  expect(conns[0]!.disconnect).toHaveBeenCalled();
  expect(h.join.mock.calls[0]![0].conn).toBeDefined();
  expect(await h.join.mock.calls[0]![0].conn).toBe(conns[1]);
});

it('a join failure on a pooled connection gives one fallback join with a new connection', async () => {
  h.join.mockImplementationOnce(async () => { throw new Error('pooled failed'); });
  const bot = await join() as { fresh: boolean };
  expect(h.join).toHaveBeenCalledTimes(2);
  expect(h.join.mock.calls[1]![0].conn).toBeUndefined();
  expect(bot.fresh).toBe(true);
});
