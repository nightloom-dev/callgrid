// Engine core against the real server (--replay scenario-a, time compressed): bots run in Chromium with a fake join instead of Jitsi,
// mirror is the real dist/engine.html. Chromium tests are skipped without it (path in CHROMIUM_PATH); static checks run without it.
import { request } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import type { Browser } from '@playwright/test';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { parseReplay, startServer } from '../../src/modules/server/server.ts';
import type { Hub } from '../../src/modules/server/server.ts';
import type { BodyToBrain, BrainToBody } from '../../src/contracts/index.ts';

const out = mkdtempSync(join(tmpdir(), 'cg-engine-'));
const root = new URL('../../', import.meta.url).pathname;
const fast = parseReplay(readFileSync(`${root}src/contracts/fixtures/scenario-a.jsonl`, 'utf8')).map((r) => ({ ...r, at: r.at / 25 }));
const removeAt = fast.at(-1)!.at + 100;
fast.push({ at: removeAt, msg: { t: 'tile.remove', ts: 1, key: 'sony', reason: 'program' } });

// polls: vibe is created natively, vibe2 has createPoll fail (fallback: hint in chat)
fast.push({ at: removeAt + 50, msg: { t: 'poll.open', ts: 1, pollKey: 'vibe', question: 'Vibe?', options: ['Food', 'Museums'] } });
fast.push({ at: removeAt + 60, msg: { t: 'poll.open', ts: 1, pollKey: 'vibe2', question: 'Fail?', options: ['Yes', 'No'] } });

let browser: Browser | undefined;
let hub: Hub;
let realHub: Hub;
const events: BodyToBrain[] = [];
const mirrorEvents: BodyToBrain[] = [];
beforeAll(async () => {
  writeFileSync(join(out, 'engine.html'), '<!doctype html><script type="module" src="/engine.js"></script>');
  hub = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay: fast, journal: () => undefined, onEvent: (_s, m) => events.push(m) });
  // real bundle: dist/engine.html from scripts/build.mjs
  execFileSync('node', ['scripts/build.mjs'], { cwd: root });
  realHub = await startServer({ port: 0, staticDir: `${root}dist`, assetsDir: `${root}assets`, replay: fast, journal: () => undefined, onEvent: (_s, m) => mirrorEvents.push(m) });
  try { browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); } catch (e) { if (process.env.CI) throw e; return; }
  // test page: core + fake join that logs joins/leaves to window.log; kick(key) acts like KICKED from Jitsi
  await build({
    stdin: { resolveDir: root, contents: `
      import { startEngine, LobbyDenied } from './src/modules/engine/core.ts';
      window.draws = 0; const log = window.log = []; const hooks = {}; const cams = window.cams = {}; let n = 0;
      const sockets = window.sockets = []; const W = WebSocket;
      window.WebSocket = class extends W { constructor(...a) { super(...a); sockets.push(this); } };
      window.kick = (key) => hooks[key].kick('moderator');
      window.mute = (key, m) => hooks[key].mute(m, 'moderator');
      window.chat = (key, text, priv) => hooks[key].chat(text, 'human', priv);
      window.poll = (id, option) => hooks[id].poll(id, option, 'human');
      window.react = (key, e) => hooks[key].react(e, 'human');
      window.part = (key, joined, name) => hooks[key].part(joined, { participantId: 'h-' + name, name, moderator: false });
      const mk = (id, name) => ({ participantId: 'p' + n++, leave: async () => { log.push('leave ' + id); },
        voice: { stop: () => log.push('voice.stop ' + id), speaking: () => false, level: () => 0, close: () => {}, speak: async (u) => { log.push('speak ' + id + ' ' + u); } },
        unmute: () => { log.push('unmute ' + id); },
        say: (t) => log.push('say ' + id + ' ' + t), rename: (n) => log.push('rename ' + id + ' ' + n),
        createPoll: async (p) => { if (p.pollKey === 'vibe2') throw new Error('no polls'); log.push('poll ' + p.pollKey); },
        onPollAnswer: (cb) => { (hooks[id] ??= {}).poll = (_id, o, by) => cb('vibe', o, by); },
        onReaction: (cb) => { (hooks[id] ??= {}).react = cb; },
        onParticipant: (cb) => { (hooks[id] ??= {}).part = cb; },
        onKicked: (cb) => { (hooks[id] ??= {}).kick = cb; }, onMuted: (cb) => { (hooks[id] ??= {}).mute = cb; },
        onChat: (cb) => { (hooks[id] ??= {}).chat = cb; } });
      startEngine({ url: 'ws://' + location.host + '/ws?session=s1&token=t', sessionId: 's1',
        // ?static: the renderer reports "frame is static" (false) and counts tile draws in the DOM (tool-bot cameras are drawn every tick); without ?static: Tool and BarChart (fill: compare the bot camera with the tile)
        renderers: location.search.includes('static') ? new Proxy({}, { get: () => ({ draw: (c) => { if (c.canvas.isConnected) window.draws++; return false; } }) })
          : { Tool: { draw: (_c, s) => { (window.states ??= {})[s.key] = s.props.state; } }, BarChart: { draw: (c) => { c.fillStyle = '#246'; c.fillRect(0, 0, c.canvas.width, c.canvas.height); } } },
        container: document.body.appendChild(document.createElement('main')),
        join: async ({ spec }) => {
          log.push('join ' + spec.key);
          if (location.search.includes('hold=' + spec.key)) await new Promise((r) => { window.release = r; });
          if (spec.role === 'operator' && location.search.includes('opfail')) throw new Error('enableLobby');
          return mk(spec.key);
        },
        knock: async ({ knock, canvas }) => {
          cams[knock.toolId] = canvas;
          log.push('knock ' + knock.toolId + ' ' + knock.displayName);
          if (knock.toolId === 'reddit-1') throw new LobbyDenied('denied');
          if (knock.toolId === 'youtube-1') throw new Error('connection failed');
          return mk(knock.toolId);
        } });`, loader: 'ts' },
    bundle: true, format: 'esm', platform: 'browser', outfile: join(out, 'engine.js'),
  });
}, 30_000);
afterAll(async () => { await hub?.close(); await realHub?.close(); await browser?.close(); });

const logOf = (page: import('@playwright/test').Page) => page.evaluate(() => (window as unknown as { log: string[] }).log);

it('bots join on tile.upsert, leave on remove, kicking one leaves the others alone', async (ctx) => {
  if (!browser) return ctx.skip();
  const page = await browser.newPage();
  await page.goto(`http://localhost:${hub.port}/engine.html`);
  // view/operator tiles of scenario-a; the tool role (U3b) creates no bots
  await vi.waitFor(async () => expect((await logOf(page)).filter((l) => l.startsWith('join'))).toHaveLength(5), { timeout: 10_000 });
  const joined = (await logOf(page)).filter((l) => l.startsWith('join'));
  expect(joined[0]).toBe('join switchboard');
  expect(joined.slice(1).sort()).toEqual(['join airpods', 'join bose', 'join sony', 'join verdict']);
  // the fixture removes airpods (kicked), the test adds remove sony
  await vi.waitFor(async () => expect((await logOf(page)).filter((l) => l.startsWith('leave')).sort()).toEqual(['leave airpods', 'leave sony']), { timeout: 10_000 });
  await vi.waitFor(() => expect(events.filter((e) => e.t === 'bot.left').map((e) => e.t === 'bot.left' && e.key).sort()).toEqual(['airpods', 'sony']));
  // Kick doesn't wait for leave: the bot's heavy synchronous leave doesn't sit between the event and the frame with brain's response
  expect(await page.evaluate(() => { (window as unknown as { kick(k: string): void }).kick('bose'); return (window as unknown as { log: string[] }).log.includes('leave bose'); })).toBe(false);
  await vi.waitFor(() => expect(events.some((e) => e.t === 'tile.kicked' && e.key === 'bose')).toBe(true));
  expect((await logOf(page)).filter((l) => l.startsWith('join'))).toHaveLength(5); // nobody reconnected
  await vi.waitFor(async () => expect(await logOf(page)).toContain('leave bose'), { timeout: 5_000 }); // no response frame: leave on the fallback deadline
  expect(await page.locator('canvas').count()).toBeGreaterThan(5); // tool tiles are drawn too
  expect(events.some((e) => e.t === 'engine.ready')).toBe(true);
  // Kick Switchboard: the operator comes back after ~2 s
  await page.evaluate(() => (window as unknown as { kick(k: string): void }).kick('switchboard'));
  await vi.waitFor(async () => expect((await logOf(page)).filter((l) => l === 'join switchboard')).toHaveLength(2), { timeout: 5000 });
  await page.close();
}, 20_000);

it('a static tile (draw → false) is not redrawn every tick', async (ctx) => {
  if (!browser) return ctx.skip();
  const page = await browser.newPage();
  await page.goto(`http://localhost:${hub.port}/engine.html?static`);
  const draws = () => page.evaluate(() => (window as unknown as { draws: number }).draws);
  await vi.waitFor(async () => expect((await logOf(page)).filter((l) => l.startsWith('leave'))).toHaveLength(2), { timeout: 10_000 });
  await page.waitForTimeout(700); // let the last upserts and exits finish drawing
  const before = await draws();
  expect(before).toBeGreaterThan(0);
  await page.waitForTimeout(700); // ≈10 ticks: no changes, no draws
  expect(await draws()).toBe(before);
  await page.close();
});

it('operator tile.remove after Kick Switchboard cancels the rejoin', async (ctx) => {
  if (!browser) return ctx.skip();
  const msg = (r: { msg: unknown }) => r.msg as { t: string; tile?: { key: string } };
  const op = fast.find((r) => msg(r).t === 'tile.upsert' && msg(r).tile?.key === 'switchboard')!;
  const replay = [fast.find((r) => msg(r).t === 'session.init')!, op, { at: op.at + 1000, msg: { t: 'tile.remove' as const, ts: 1, key: 'switchboard', reason: 'program' as const } }];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay, journal: () => undefined, onEvent: () => undefined });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${h.port}/engine.html`);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('join switchboard'), { timeout: 10_000 });
  await page.evaluate(() => (window as unknown as { kick(k: string): void }).kick('switchboard'));
  await page.waitForTimeout(3000); // REJOIN_MS = 2000 in real time: remove at 1 s cancelled the timer
  expect((await logOf(page)).filter((l) => l === 'join switchboard')).toHaveLength(1);
  await page.close(); await h.close();
}, 20_000);

it('session.end before leave (no response frame) cancels the deferred leave of a kicked bot', async (ctx) => {
  if (!browser) return ctx.skip();
  const msg = (r: { msg: unknown }) => r.msg as { t: string; tile?: { key: string } };
  const replay = [fast.find((r) => msg(r).t === 'session.init')!, fast.find((r) => msg(r).t === 'tile.upsert' && msg(r).tile?.key === 'switchboard')!];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay, journal: () => undefined, onEvent: () => undefined });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${h.port}/engine.html`);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('join switchboard'), { timeout: 10_000 });
  await page.evaluate(() => (window as unknown as { kick(k: string): void }).kick('switchboard'));
  h.send('s1', { t: 'session.end', ts: 1, reason: 'test' });
  await page.waitForTimeout(600); // fallback KICK_LEAVE_MS = 2000 has not expired yet, no response frame
  expect((await logOf(page)).filter((l) => l === 'leave switchboard')).toHaveLength(0); // the server already threw out the kicked bot, no leave needed
  await page.close(); await h.close();
}, 20_000);

it('a kicked bot leaves right after the frame with the brain response, without waiting for the fallback deadline', async (ctx) => {
  if (!browser) return ctx.skip();
  const msg = (r: { msg: unknown }) => r.msg as { t: string; tile?: { key: string } };
  const replay = [fast.find((r) => msg(r).t === 'session.init')!, fast.find((r) => msg(r).t === 'tile.upsert' && msg(r).tile?.key === 'switchboard')!];
  const reply = fast.find((r) => msg(r).t === 'tile.upsert' && msg(r).tile?.key === 'bose')!.msg;
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay, journal: () => undefined, onEvent: () => undefined });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${h.port}/engine.html`);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('join switchboard'), { timeout: 10_000 });
  await page.evaluate(() => (window as unknown as { kick(k: string): void }).kick('switchboard'));
  await page.waitForTimeout(300);
  expect(await logOf(page)).not.toContain('leave switchboard'); // no response frame yet
  h.send('s1', { ...(reply as object), ts: 1 } as never);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('leave switchboard'), { timeout: 1_500 }); // < 2000 ms fallback deadline
  await page.close(); await h.close();
}, 20_000);

it('speak that arrives before the bot joins plays after the join (waits for the bot promise)', async (ctx) => {
  if (!browser) return ctx.skip();
  const msg = (r: { msg: unknown }) => r.msg as { t: string; tile?: { key: string } };
  const replay = [fast.find((r) => msg(r).t === 'session.init')!, fast.find((r) => msg(r).t === 'tile.upsert' && msg(r).tile?.key === 'switchboard')!];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay, journal: () => undefined, onEvent: () => undefined });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${h.port}/engine.html?hold=switchboard`);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('join switchboard'), { timeout: 10_000 }); // join is stuck: no bot yet
  h.send('s1', { t: 'speak', ts: 1, key: 'switchboard', audioUrl: '/api/audio/a1', text: 'hi', durationMs: 1000 });
  await page.waitForTimeout(300);
  expect((await logOf(page)).some((l) => l.startsWith('speak'))).toBe(false);
  await page.evaluate(() => (window as unknown as { release(): void }).release());
  await vi.waitFor(async () => expect(await logOf(page)).toContain('speak switchboard /api/audio/a1'));
  await page.close(); await h.close();
}, 20_000);

it('tool.knock: Admit → lobby.admitted + bot.joined, Deny → lobby.denied; Mute/Kick/chat → protocol events', async (ctx) => {
  if (!browser) return ctx.skip();
  const page = await browser.newPage();
  const evs: BodyToBrain[] = [];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay: fast, journal: () => undefined, onEvent: (_s, m) => evs.push(m) });
  await page.goto(`http://localhost:${h.port}/engine.html`);
  const call = (f: string, ...a: unknown[]) => page.evaluate(([n, args]) => (window as unknown as Record<string, (...x: unknown[]) => void>)[n as string]!(...(args as unknown[])), [f, a]);
  await vi.waitFor(() => expect(evs.some((e) => e.t === 'lobby.denied')).toBe(true), { timeout: 10_000 });
  await vi.waitFor(() => expect(evs.filter((e) => e.t === 'lobby.denied').length).toBeGreaterThanOrEqual(2), { timeout: 10_000 });
  const denied = evs.filter((e) => e.t === 'lobby.denied') as { toolId: string; by?: string }[];
  expect(denied.find((e) => e.toolId === 'reddit-1')?.by).toBe('moderator'); // human Deny
  expect(denied.find((e) => e.toolId === 'youtube-1')).toEqual(expect.not.objectContaining({ by: expect.anything() })); // join failure: no by
  expect(evs.some((e) => e.t === 'lobby.admitted' && e.toolId === 'prices-1')).toBe(true);
  expect(evs.some((e) => e.t === 'bot.joined' && 'toolId' in e && e.toolId === 'prices-1')).toBe(true);
  expect((await logOf(page)).some((l) => l === 'knock reddit-1 💬 Reddit Search · $0.0010 · ~1.2s')).toBe(true);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('join bose'));
  // tool.bind prices-1 → bars: the bot camera is drawn in the frame loop in the same frame as the bars tile; the bot is renamed, no join
  await vi.waitFor(async () => expect(await logOf(page)).toContain('rename prices-1 Value score'), { timeout: 10_000 });
  expect(await page.evaluate(() => (window as unknown as { cams: Record<string, HTMLCanvasElement> }).cams['prices-1']!.toDataURL()))
    .toBe(await page.evaluate(() => document.querySelector<HTMLCanvasElement>('canvas[data-key=bars]')!.toDataURL()));
  expect((await logOf(page)).filter((l) => l.includes('join prices-1') || l.includes('join bars'))).toEqual([]);
  await call('mute', 'prices-1', true);
  await call('kick', 'prices-1');
  await call('mute', 'switchboard', true);
  expect(await logOf(page)).toContain('voice.stop switchboard'); // Mute cuts off speech
  // speak / speak.stop reach the bot voice (the "before join" case is a separate test above)
  h.send('s1', { t: 'speak', ts: 1, key: 'switchboard', audioUrl: '/api/audio/a1', text: 'hi', durationMs: 1000 });
  await vi.waitFor(async () => expect(await logOf(page)).toContain('speak switchboard /api/audio/a1'));
  const stops = (await logOf(page)).filter((l) => l === 'voice.stop switchboard').length;
  h.send('s1', { t: 'speak.stop', ts: 1, key: 'switchboard' });
  await vi.waitFor(async () => expect((await logOf(page)).filter((l) => l === 'voice.stop switchboard').length).toBe(stops + 1));
  await call('chat', 'switchboard', 'compare headphones', false);
  await call('chat', 'bose', 'off', true);
  await call('chat', 'prices-1', 'psst', true);
  await call('chat', 'bose', 'hi everyone', false); // public chat only from the operator
  await vi.waitFor(() => expect(evs.filter((e) => e.t === 'chat.received')).toHaveLength(3));
  expect(evs.filter((e) => e.t === 'tile.muted').map((e) => e.t === 'tile.muted' && [(e as { toolId?: string; key?: string }).toolId ?? (e as { key?: string }).key, e.muted, e.by])).toEqual([['prices-1', true, 'moderator'], ['switchboard', true, 'moderator']]);
  expect(evs.some((e) => e.t === 'tile.kicked' && 'toolId' in e && e.toolId === 'prices-1')).toBe(true);
  expect(evs.filter((e) => e.t === 'chat.received')).toMatchObject([{ text: 'compare headphones', from: 'human' }, { text: 'off', toKey: 'bose' }, { text: 'psst', toKey: 'bars' }]);
  // "on" after Mute unmutes and sends tile.muted false without chat.received; "on" to an unmuted tile does nothing
  await call('chat', 'bose', 'on', true);
  await call('chat', 'switchboard', ' ON ', true);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('unmute switchboard'));
  expect(await logOf(page)).not.toContain('unmute bose');
  expect(evs.filter((e) => e.t === 'tile.muted' && !e.muted)).toMatchObject([{ key: 'switchboard', by: 'human' }]);
  expect(evs.filter((e) => e.t === 'chat.received')).toHaveLength(3);
  await page.close(); await h.close();
}, 20_000);

it('lastEventToFrameMs is measured from the bot Mute, not from the next upsert', async (ctx) => {
  if (!browser) return ctx.skip();
  const msg = (r: { msg: unknown }) => r.msg as { t: string; tile?: { key: string } };
  const op = fast.find((r) => msg(r).t === 'tile.upsert' && msg(r).tile?.key === 'switchboard')!;
  const replay = [fast.find((r) => msg(r).t === 'session.init')!, op, { ...op, at: op.at + 2500 }];
  const evs: BodyToBrain[] = [];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay, journal: () => undefined, onEvent: (_s, m) => evs.push(m) });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${h.port}/engine.html`);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('join switchboard'), { timeout: 10_000 });
  await page.evaluate(() => (window as unknown as { mute(k: string, m: boolean): void }).mute('switchboard', true));
  // the second upsert arrives ≥2 s later: measured from it alone it would be ~one frame, from Mute it is seconds
  await vi.waitFor(() => expect(evs.some((e) => e.t === 'metrics' && (e.lastEventToFrameMs ?? 0) >= 1000)).toBe(true), { timeout: 15_000 });
  await page.close(); await h.close();
}, 20_000);

it('operator did not join (enableLobby failed): no tool bot knocks, all knocks are lobby.denied without by, no engine.ready', async (ctx) => {
  if (!browser) return ctx.skip();
  const page = await browser.newPage();
  const evs: BodyToBrain[] = [];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay: fast, journal: () => undefined, onEvent: (_s, m) => evs.push(m) });
  await page.goto(`http://localhost:${h.port}/engine.html?opfail=1`);
  await vi.waitFor(() => expect(evs.filter((e) => e.t === 'lobby.denied').length).toBeGreaterThanOrEqual(4), { timeout: 10_000 });
  expect((evs.filter((e) => e.t === 'lobby.denied') as { by?: string }[]).every((e) => e.by === undefined)).toBe(true);
  expect((await logOf(page)).some((l) => l.startsWith('knock'))).toBe(false);
  expect(evs.some((e) => e.t === 'engine.ready' || e.t === 'lobby.admitted')).toBe(false);
  await page.close(); await h.close();
}, 20_000);

it('WS drop → reconnect without losing tiles or bots, events from the outage are delivered', async (ctx) => {
  if (!browser) return ctx.skip();
  const evs: BodyToBrain[] = [];
  const keep = fast.filter((r) => { const m = r.msg as BrainToBody; return m.t === 'session.init' || (m.t === 'tile.upsert' && m.tile.role !== 'tool'); });
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay: keep, journal: () => undefined, onEvent: (_s, m) => evs.push(m) });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${h.port}/engine.html`);
  await vi.waitFor(async () => expect((await logOf(page)).filter((l) => l.startsWith('join'))).toHaveLength(5), { timeout: 10_000 });
  const canvases = await page.locator('canvas').count();
  await page.evaluate(() => {
    const w = window as unknown as { sockets: WebSocket[]; chat(k: string, t: string, p: boolean): void };
    w.sockets.at(-1)!.close();
    w.chat('switchboard', 'during outage', false); // goes to the buffer, not lost
  });
  await vi.waitFor(() => expect(evs.some((e) => e.t === 'chat.received' && e.text === 'during outage')).toBe(true), { timeout: 10_000 });
  expect(await page.evaluate(() => (window as unknown as { sockets: unknown[] }).sockets.length)).toBe(2);
  expect(evs.filter((e) => e.t === 'engine.ready').length).toBeGreaterThanOrEqual(2); // after the repeated init
  expect((await logOf(page)).filter((l) => l.startsWith('join'))).toHaveLength(5); // bots were not recreated
  expect(await page.locator('canvas').count()).toBe(canvases);
  expect(evs.filter((e) => e.t === 'bot.left')).toEqual([]);
  await page.close(); await h.close();
}, 20_000);

const toolTile = (state: 'running'): BrainToBody => ({ t: 'tile.upsert' as const, ts: 1, tile: { key: 'tool:t1', kind: 'Tool' as const, partial: false, order: 9, displayName: 'T1', role: 'tool' as const,
  props: { name: 'T1', capability: 'c', priceUsd: 0.001, state } } });
const init = fast.find((r) => (r.msg as BrainToBody).t === 'session.init')!.msg as BrainToBody;

it('tool.status reaches the tool:<id> tile and, after tool.bind, the bound tile', async (ctx) => {
  if (!browser) return ctx.skip();
  const evs: BodyToBrain[] = [];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay: [], journal: () => undefined, onEvent: (_s, m) => evs.push(m) });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${h.port}/engine.html`);
  const state = () => page.evaluate(() => (window as unknown as { states?: Record<string, string> }).states?.['tool:t1']);
  await vi.waitFor(() => expect(h.send('s1', init)).toBe(true));
  h.send('s1', { t: 'tool.knock', ts: 1, toolId: 't1', capability: 'c', displayName: 'T1 · $0.0010', priceUsd: 0.001, p50Ms: 1 });
  h.send('s1', toolTile('running'));
  await vi.waitFor(() => expect(evs.some((e) => e.t === 'lobby.admitted')).toBe(true));
  h.send('s1', { t: 'tool.bind', ts: 1, toolId: 't1', key: 'other' });
  h.send('s1', { t: 'tool.status', ts: 1, toolId: 't1', state: 'done', badge: '✓' });
  await vi.waitFor(async () => expect(await state()).toBe('done'));
  await page.close(); await h.close();
}, 20_000);

it('a repeated tool.knock while a knock is pending does not create a second bot', async (ctx) => {
  if (!browser) return ctx.skip();
  const evs: BodyToBrain[] = [];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay: [], journal: () => undefined, onEvent: (_s, m) => evs.push(m) });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${h.port}/engine.html`);
  await vi.waitFor(() => expect(h.send('s1', init)).toBe(true));
  const knock = { t: 'tool.knock', ts: 1, toolId: 't1', capability: 'c', displayName: 'T1 · $0.0010', priceUsd: 0.001, p50Ms: 1 } as const;
  h.send('s1', knock); h.send('s1', knock);
  await vi.waitFor(() => expect(evs.some((e) => e.t === 'lobby.admitted')).toBe(true));
  await page.waitForTimeout(500); // real time: a second knock could have arrived
  expect(evs.filter((e) => e.t === 'lobby.admitted' || e.t === 'lobby.denied')).toHaveLength(1);
  await page.close(); await h.close();
}, 20_000);

it('tool.bind to a key with a view bot: the view bot leaves, one participant per key', async (ctx) => {
  if (!browser) return ctx.skip();
  const evs: BodyToBrain[] = [];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay: [], journal: () => undefined, onEvent: (_s, m) => evs.push(m) });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${h.port}/engine.html`);
  await vi.waitFor(() => expect(h.send('s1', init)).toBe(true));
  h.send('s1', { ...toolTile('running'), tile: { ...(toolTile('running') as { tile: object }).tile, key: 'host1', role: 'view', displayName: 'Host One' } } as BrainToBody);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('join host1'));
  h.send('s1', { t: 'tool.knock', ts: 1, toolId: 't1', capability: 'c', displayName: 'T1 · $0.0010', priceUsd: 0.001, p50Ms: 1 });
  await vi.waitFor(() => expect(evs.some((e) => e.t === 'lobby.admitted')).toBe(true));
  h.send('s1', { t: 'tool.bind', ts: 1, toolId: 't1', key: 'host1' });
  await vi.waitFor(async () => expect((await logOf(page)).filter((l) => l.startsWith('leave'))).toEqual(['leave host1']));
  await vi.waitFor(() => expect(evs.filter((e) => e.t === 'bot.left')).toMatchObject([{ key: 'host1' }]));
  // the key's voice and events go through the tool's bot: speak → its voice, Mute/Kick carry key and toolId
  h.send('s1', { t: 'speak', ts: 1, key: 'host1', audioUrl: '/api/audio/h1', text: 'hi', durationMs: 1000 });
  await vi.waitFor(async () => expect(await logOf(page)).toContain('speak t1 /api/audio/h1'));
  h.send('s1', { t: 'speak.stop', ts: 1, key: 'host1' });
  await vi.waitFor(async () => expect(await logOf(page)).toContain('voice.stop t1'));
  await page.evaluate(() => (window as unknown as { mute(k: string, m: boolean): void }).mute('t1', true));
  await page.evaluate(() => (window as unknown as { kick(k: string): void }).kick('t1'));
  await vi.waitFor(() => expect(evs.filter((e) => e.t === 'tile.muted' || e.t === 'tile.kicked')).toMatchObject([{ t: 'tile.muted', key: 'host1', toolId: 't1', muted: true }, { t: 'tile.kicked', key: 'host1', toolId: 't1' }]));
  await page.close(); await h.close();
}, 20_000);

it('tile.remove of a bound tile and tool.leave remove the tool bot; metrics carries frameMs', async (ctx) => {
  if (!browser) return ctx.skip();
  const evs: BodyToBrain[] = [];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay: [], journal: () => undefined, onEvent: (_s, m) => evs.push(m) });
  const page = await browser.newPage();
  await page.clock.install(); // fake page clock: BADGE_MS is checked by fast-forwarding, not waiting
  await page.goto(`http://localhost:${h.port}/engine.html`);
  await vi.waitFor(() => expect(h.send('s1', init)).toBe(true));
  const knock = (id: string) => h.send('s1', { t: 'tool.knock', ts: 1, toolId: id, capability: 'c', displayName: `${id} · $0.0010`, priceUsd: 0.001, p50Ms: 1 });
  knock('t1'); knock('t2');
  await vi.waitFor(() => expect(evs.filter((e) => e.t === 'lobby.admitted')).toHaveLength(2));
  h.send('s1', { t: 'tool.bind', ts: 1, toolId: 't1', key: 'bars' });
  h.send('s1', { t: 'tool.bind', ts: 1, toolId: 't2', key: 'other' });
  h.send('s1', { t: 'tile.remove', ts: 1, key: 'bars', reason: 'program' });
  await vi.waitFor(async () => expect((await logOf(page)).filter((l) => l.startsWith('leave'))).toEqual(['leave t1']), { timeout: 5000 });
  await vi.waitFor(() => expect(evs.filter((e) => e.t === 'bot.left')).toMatchObject([{ toolId: 't1' }]));
  h.send('s1', { t: 'tool.leave', ts: 1, toolId: 't2', badge: '$0.00 · empty' });
  const leaves = async () => (await logOf(page)).filter((l) => l.startsWith('leave'));
  await logOf(page); // round trip to the page: tool.leave over the local socket is already handled
  await page.clock.fastForward(1400);
  expect(await leaves()).toEqual(['leave t1']); // the badge is shown, the bot is still there
  await page.clock.fastForward(200);
  await vi.waitFor(async () => expect(await leaves()).toEqual(['leave t1', 'leave t2'])); // and leaves after 1.5 s (≤ 2 s)
  await vi.waitFor(() => expect(evs.filter((e) => e.t === 'metrics').length).toBeGreaterThan(0), { timeout: 5000 });
  const m = evs.find((e) => e.t === 'metrics') as { frameMs?: number };
  expect(m.frameMs).toBeGreaterThanOrEqual(0);
  expect(m.frameMs).toBeLessThan(1000);
  await page.close(); await h.close();
}, 20_000);

it('socket closed with code 4000 replaced → the client does not reconnect', async (ctx) => {
  if (!browser) return ctx.skip();
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay: [], journal: () => undefined });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${h.port}/engine.html`);
  const count = () => page.evaluate(() => (window as unknown as { sockets: unknown[] }).sockets.length);
  await vi.waitFor(async () => expect(await count()).toBe(1));
  // second client only after the first is OPEN: otherwise the server could register them in another order
  await vi.waitFor(async () => expect(await page.evaluate(() => (window as unknown as { sockets: WebSocket[] }).sockets[0]?.readyState)).toBe(WebSocket.OPEN));
  await page.evaluate(() => { new WebSocket(`ws://${location.host}/ws?session=s1&token=t`); }); // the second client replaces the first
  await page.waitForTimeout(1200); // real time: the first retry delay is 250 ms
  expect(await count()).toBe(2);
  await page.close(); await h.close();
}, 20_000);

it('operator: greeting, poll (native and fallback), answers, reactions, human join/left without bots', async (ctx) => {
  if (!browser) return ctx.skip();
  const page = await browser.newPage();
  const evs: BodyToBrain[] = [];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay: fast, journal: () => undefined, onEvent: (_s, m) => evs.push(m) });
  await page.goto(`http://localhost:${h.port}/engine.html`);
  const call = (f: string, ...a: unknown[]) => page.evaluate(([n, args]) => (window as unknown as Record<string, (...x: unknown[]) => void>)[n as string]!(...(args as unknown[])), [f, a]);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('poll vibe'), { timeout: 10_000 });
  await vi.waitFor(async () => expect((await logOf(page)).some((l) => l.includes('Create a poll'))).toBe(true));
  const log = await logOf(page);
  expect(log.filter((l) => l.startsWith('say switchboard') && !l.includes('Tip:'))).toEqual([
    'say switchboard Type what you want to compare or plan — e.g. "Compare Sony WH-1000XM5, AirPods Max and Bose QC Ultra" or "Plan 3 days in Lisbon under $1,200". Admit or deny tools in the lobby. Mute a filter, kick a card.',
    'say switchboard Fail? Create a poll with options Yes / No, or just type one.']);
  await call('poll', 'switchboard', 'Museums'); // native answer
  await call('chat', 'switchboard', 'no', false); // a word in chat while vibe2 is open
  await call('chat', 'switchboard', 'compare headphones', false); // not an option: a query
  await call('react', 'switchboard', '🔥');
  await call('part', 'switchboard', true, 'Alex');
  await call('part', 'switchboard', true, 'Bose QC Ultra'); // our tile name is not a human
  await call('part', 'switchboard', false, 'Alex');
  await vi.waitFor(() => expect(evs.filter((e) => e.t === 'human.left')).toHaveLength(1));
  expect(evs.filter((e) => e.t === 'poll.answered')).toMatchObject([{ pollKey: 'vibe', option: 'Museums', by: 'human' }, { pollKey: 'vibe2', option: 'No' }]);
  expect(evs.filter((e) => e.t === 'chat.received')).toMatchObject([{ text: 'compare headphones' }]);
  expect(evs.filter((e) => e.t === 'reaction')).toMatchObject([{ emoji: '🔥', from: 'human' }]);
  expect(evs.filter((e) => e.t === 'human.joined' || e.t === 'human.left').map((e) => e.t === 'human.joined' || e.t === 'human.left' ? [e.t, e.name] : 0)).toEqual([['human.joined', 'Alex'], ['human.left', 'Alex']]);
  await page.close(); await h.close();
}, 20_000);

it('mirror: the real dist/engine.html?mirror=1 without session shows tiles and joins no bots', async (ctx) => {
  if (!browser) return ctx.skip();
  const page = await browser.newPage();
  await page.goto(`http://localhost:${realHub.port}/engine.html?mirror=1`);
  await vi.waitFor(async () => expect(await page.locator('canvas').count()).toBeGreaterThanOrEqual(3), { timeout: 4_000 });
  expect(mirrorEvents.map((e) => e.t)).toContain('engine.ready');
  expect(mirrorEvents.filter((e) => e.t === 'bot.joined')).toEqual([]);
  await page.close();
}, 15_000);

it('tile fonts are served at the loadFonts path as font/woff2', async () => {
  const r = await fetch(`http://localhost:${hub.port}/assets/fonts/inter-latin-700-normal.woff2`);
  expect([r.status, r.headers.get('content-type')]).toEqual([200, 'font/woff2']);
});

// raw http.request: fetch normalizes `..` itself and would hide the traversal
const rawStatus = (path: string) => new Promise<number>((ok, fail) => {
  request({ port: hub.port, path }, (r) => { r.resume(); ok(r.statusCode ?? 0); }).on('error', fail).end();
});
it('/assets/ does not allow escaping the directory', async () => {
  expect(await rawStatus('/assets/..%2feslint.config.js')).toBe(404);
  expect(await rawStatus('/assets/../eslint.config.js')).toBe(404);
});
