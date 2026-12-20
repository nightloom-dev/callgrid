// Ядро движка против настоящего server (--replay scenario-a, время сжато): боты — в Chromium с фейком входа вместо Jitsi,
// mirror — настоящий dist/engine.html. Тесты в Chromium без него пропускаются (путь — CHROMIUM_PATH); проверки статики идут и без него.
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

// опросы: vibe — нативный создаётся, vibe2 — createPoll падает (запасной план: подсказка в чате)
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
  // настоящий бандл: dist/engine.html из scripts/build.mjs
  execFileSync('node', ['scripts/build.mjs'], { cwd: root });
  realHub = await startServer({ port: 0, staticDir: `${root}dist`, assetsDir: `${root}assets`, replay: fast, journal: () => undefined, onEvent: (_s, m) => mirrorEvents.push(m) });
  try { browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); } catch (e) { if (process.env.CI) throw e; return; }
  // тестовая страница: ядро + фейковый вход, пишущий журнал входов/выходов в window.log; kick(key) — как KICKED от Jitsi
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
        // ?static: рендерер сообщает «кадр статичный» (false) и считает отрисовки плиток в DOM (камеры tool-ботов рисуются каждый тик); без ?static — Tool и BarChart (заливка: сравнение камеры бота с плиткой)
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

it('боты входят по tile.upsert, уходят по remove, kick одного не трогает остальных', async (ctx) => {
  if (!browser) return ctx.skip();
  const page = await browser.newPage();
  await page.goto(`http://localhost:${hub.port}/engine.html`);
  // view/operator-плитки scenario-a; tool-роль (U3b) ботов не создаёт
  await vi.waitFor(async () => expect((await logOf(page)).filter((l) => l.startsWith('join'))).toHaveLength(5), { timeout: 10_000 });
  const joined = (await logOf(page)).filter((l) => l.startsWith('join'));
  expect(joined[0]).toBe('join switchboard');
  expect(joined.slice(1).sort()).toEqual(['join airpods', 'join bose', 'join sony', 'join verdict']);
  // фикстура убирает airpods (kicked), тест добавляет remove sony
  await vi.waitFor(async () => expect((await logOf(page)).filter((l) => l.startsWith('leave')).sort()).toEqual(['leave airpods', 'leave sony']), { timeout: 10_000 });
  await vi.waitFor(() => expect(events.filter((e) => e.t === 'bot.left').map((e) => e.t === 'bot.left' && e.key).sort()).toEqual(['airpods', 'sony']));
  // Kick не ждёт leave: тяжёлый синхронный leave бота не стоит между событием и кадром с ответом brain (AC-8)
  expect(await page.evaluate(() => { (window as unknown as { kick(k: string): void }).kick('bose'); return (window as unknown as { log: string[] }).log.includes('leave bose'); })).toBe(false);
  await vi.waitFor(() => expect(events.some((e) => e.t === 'tile.kicked' && e.key === 'bose')).toBe(true));
  expect((await logOf(page)).filter((l) => l.startsWith('join'))).toHaveLength(5); // никто не переподключался
  await vi.waitFor(async () => expect(await logOf(page)).toContain('leave bose'), { timeout: 5_000 }); // нет кадра-ответа — leave по запасному сроку
  expect(await page.locator('canvas').count()).toBeGreaterThan(5); // tool-плитки рисуются тоже
  expect(events.some((e) => e.t === 'engine.ready')).toBe(true);
  // §5.8: Kick Switchboard — оператор возвращается через ~2 с
  await page.evaluate(() => (window as unknown as { kick(k: string): void }).kick('switchboard'));
  await vi.waitFor(async () => expect((await logOf(page)).filter((l) => l === 'join switchboard')).toHaveLength(2), { timeout: 5000 });
  await page.close();
}, 20_000);

it('статичная плитка (draw → false) не перерисовывается каждый тик (§6.1)', async (ctx) => {
  if (!browser) return ctx.skip();
  const page = await browser.newPage();
  await page.goto(`http://localhost:${hub.port}/engine.html?static`);
  const draws = () => page.evaluate(() => (window as unknown as { draws: number }).draws);
  await vi.waitFor(async () => expect((await logOf(page)).filter((l) => l.startsWith('leave'))).toHaveLength(2), { timeout: 10_000 });
  await page.waitForTimeout(700); // дорисовать последние upsert'ы и выходы
  const before = await draws();
  expect(before).toBeGreaterThan(0);
  await page.waitForTimeout(700); // ≈10 тиков: без изменений — ни одной отрисовки
  expect(await draws()).toBe(before);
  await page.close();
});

it('tile.remove оператора после Kick Switchboard отменяет перезаход (§5.8)', async (ctx) => {
  if (!browser) return ctx.skip();
  const msg = (r: { msg: unknown }) => r.msg as { t: string; tile?: { key: string } };
  const op = fast.find((r) => msg(r).t === 'tile.upsert' && msg(r).tile?.key === 'switchboard')!;
  const replay = [fast.find((r) => msg(r).t === 'session.init')!, op, { at: op.at + 1000, msg: { t: 'tile.remove' as const, ts: 1, key: 'switchboard', reason: 'program' as const } }];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay, journal: () => undefined, onEvent: () => undefined });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${h.port}/engine.html`);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('join switchboard'), { timeout: 10_000 });
  await page.evaluate(() => (window as unknown as { kick(k: string): void }).kick('switchboard'));
  await page.waitForTimeout(3000); // REJOIN_MS = 2000 в реальном времени: remove на 1 с отменил таймер
  expect((await logOf(page)).filter((l) => l === 'join switchboard')).toHaveLength(1);
  await page.close(); await h.close();
}, 20_000);

it('session.end раньше leave (нет кадра с ответом) отменяет отложенный leave кикнутого бота', async (ctx) => {
  if (!browser) return ctx.skip();
  const msg = (r: { msg: unknown }) => r.msg as { t: string; tile?: { key: string } };
  const replay = [fast.find((r) => msg(r).t === 'session.init')!, fast.find((r) => msg(r).t === 'tile.upsert' && msg(r).tile?.key === 'switchboard')!];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay, journal: () => undefined, onEvent: () => undefined });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${h.port}/engine.html`);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('join switchboard'), { timeout: 10_000 });
  await page.evaluate(() => (window as unknown as { kick(k: string): void }).kick('switchboard'));
  h.send('s1', { t: 'session.end', ts: 1, reason: 'test' });
  await page.waitForTimeout(600); // запасной KICK_LEAVE_MS = 2000 ещё не истёк, кадра-ответа нет
  expect((await logOf(page)).filter((l) => l === 'leave switchboard')).toHaveLength(0); // кикнутого сервер уже выкинул, leave не нужен
  await page.close(); await h.close();
}, 20_000);

it('leave кикнутого уходит сразу после кадра с ответом brain, не дожидаясь запасного срока', async (ctx) => {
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
  expect(await logOf(page)).not.toContain('leave switchboard'); // кадра-ответа ещё нет
  h.send('s1', { ...(reply as object), ts: 1 } as never);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('leave switchboard'), { timeout: 1_500 }); // < 2000 мс запасного срока
  await page.close(); await h.close();
}, 20_000);

it('speak, пришедший раньше входа бота, играет после входа (ждёт промис бота)', async (ctx) => {
  if (!browser) return ctx.skip();
  const msg = (r: { msg: unknown }) => r.msg as { t: string; tile?: { key: string } };
  const replay = [fast.find((r) => msg(r).t === 'session.init')!, fast.find((r) => msg(r).t === 'tile.upsert' && msg(r).tile?.key === 'switchboard')!];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay, journal: () => undefined, onEvent: () => undefined });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${h.port}/engine.html?hold=switchboard`);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('join switchboard'), { timeout: 10_000 }); // join завис: бота ещё нет
  h.send('s1', { t: 'speak', ts: 1, key: 'switchboard', audioUrl: '/api/audio/a1', text: 'hi', durationMs: 1000 });
  await page.waitForTimeout(300);
  expect((await logOf(page)).some((l) => l.startsWith('speak'))).toBe(false);
  await page.evaluate(() => (window as unknown as { release(): void }).release());
  await vi.waitFor(async () => expect(await logOf(page)).toContain('speak switchboard /api/audio/a1'));
  await page.close(); await h.close();
}, 20_000);

it('tool.knock: Admit → lobby.admitted + bot.joined, Deny → lobby.denied; Mute/Kick/чат → события протокола', async (ctx) => {
  if (!browser) return ctx.skip();
  const page = await browser.newPage();
  const evs: BodyToBrain[] = [];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay: fast, journal: () => undefined, onEvent: (_s, m) => evs.push(m) });
  await page.goto(`http://localhost:${h.port}/engine.html`);
  const call = (f: string, ...a: unknown[]) => page.evaluate(([n, args]) => (window as unknown as Record<string, (...x: unknown[]) => void>)[n as string]!(...(args as unknown[])), [f, a]);
  await vi.waitFor(() => expect(evs.some((e) => e.t === 'lobby.denied')).toBe(true), { timeout: 10_000 });
  await vi.waitFor(() => expect(evs.filter((e) => e.t === 'lobby.denied').length).toBeGreaterThanOrEqual(2), { timeout: 10_000 });
  const denied = evs.filter((e) => e.t === 'lobby.denied') as { toolId: string; by?: string }[];
  expect(denied.find((e) => e.toolId === 'reddit-1')?.by).toBe('moderator'); // Deny человека
  expect(denied.find((e) => e.toolId === 'youtube-1')).toEqual(expect.not.objectContaining({ by: expect.anything() })); // сбой входа — без by
  expect(evs.some((e) => e.t === 'lobby.admitted' && e.toolId === 'prices-1')).toBe(true);
  expect(evs.some((e) => e.t === 'bot.joined' && 'toolId' in e && e.toolId === 'prices-1')).toBe(true);
  expect((await logOf(page)).some((l) => l === 'knock reddit-1 💬 Reddit Search · $0.0010 · ~1.2s')).toBe(true);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('join bose'));
  // tool.bind prices-1 → bars: камера бота рисуется в цикле кадра тем же кадром, что плитка bars; бот переименован, входа нет
  await vi.waitFor(async () => expect(await logOf(page)).toContain('rename prices-1 Value score'), { timeout: 10_000 });
  expect(await page.evaluate(() => (window as unknown as { cams: Record<string, HTMLCanvasElement> }).cams['prices-1']!.toDataURL()))
    .toBe(await page.evaluate(() => document.querySelector<HTMLCanvasElement>('canvas[data-key=bars]')!.toDataURL()));
  expect((await logOf(page)).filter((l) => l.includes('join prices-1') || l.includes('join bars'))).toEqual([]);
  await call('mute', 'prices-1', true);
  await call('kick', 'prices-1');
  await call('mute', 'switchboard', true);
  expect(await logOf(page)).toContain('voice.stop switchboard'); // Mute обрывает речь (§6.4)
  // speak / speak.stop доходят до голоса бота, (случай «раньше входа» — отдельный тест выше)
  h.send('s1', { t: 'speak', ts: 1, key: 'switchboard', audioUrl: '/api/audio/a1', text: 'hi', durationMs: 1000 });
  await vi.waitFor(async () => expect(await logOf(page)).toContain('speak switchboard /api/audio/a1'));
  const stops = (await logOf(page)).filter((l) => l === 'voice.stop switchboard').length;
  h.send('s1', { t: 'speak.stop', ts: 1, key: 'switchboard' });
  await vi.waitFor(async () => expect((await logOf(page)).filter((l) => l === 'voice.stop switchboard').length).toBe(stops + 1));
  await call('chat', 'switchboard', 'compare headphones', false);
  await call('chat', 'bose', 'off', true);
  await call('chat', 'prices-1', 'psst', true);
  await call('chat', 'bose', 'hi everyone', false); // публичное — только от оператора
  await vi.waitFor(() => expect(evs.filter((e) => e.t === 'chat.received')).toHaveLength(3));
  expect(evs.filter((e) => e.t === 'tile.muted').map((e) => e.t === 'tile.muted' && [(e as { toolId?: string; key?: string }).toolId ?? (e as { key?: string }).key, e.muted, e.by])).toEqual([['prices-1', true, 'moderator'], ['switchboard', true, 'moderator']]);
  expect(evs.some((e) => e.t === 'tile.kicked' && 'toolId' in e && e.toolId === 'prices-1')).toBe(true);
  expect(evs.filter((e) => e.t === 'chat.received')).toMatchObject([{ text: 'compare headphones', from: 'human' }, { text: 'off', toKey: 'bose' }, { text: 'psst', toKey: 'bars' }]);
  // ADR-0008: «on» после Mute — unmute и tile.muted false без chat.received; «on» невыключенной плитке — тишина
  await call('chat', 'bose', 'on', true);
  await call('chat', 'switchboard', ' ON ', true);
  await vi.waitFor(async () => expect(await logOf(page)).toContain('unmute switchboard'));
  expect(await logOf(page)).not.toContain('unmute bose');
  expect(evs.filter((e) => e.t === 'tile.muted' && !e.muted)).toMatchObject([{ key: 'switchboard', by: 'human' }]);
  expect(evs.filter((e) => e.t === 'chat.received')).toHaveLength(3);
  await page.close(); await h.close();
}, 20_000);

it('K4: замер lastEventToFrameMs идёт от Mute бота, а не от следующего upsert', async (ctx) => {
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
  // второй upsert приходит ≥2 с спустя: от него одного замер был бы ~кадром, от Mute — секундами
  await vi.waitFor(() => expect(evs.some((e) => e.t === 'metrics' && (e.lastEventToFrameMs ?? 0) >= 1000)).toBe(true), { timeout: 15_000 });
  await page.close(); await h.close();
}, 20_000);

it('оператор не вошёл (enableLobby упал): ни один tool-бот не стучится, все стуки — lobby.denied без by, engine.ready нет', async (ctx) => {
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

it('обрыв WS → переподключение без потери плиток и ботов, события за время обрыва доходят', async (ctx) => {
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
    w.chat('switchboard', 'during outage', false); // уходит в буфер, не теряется
  });
  await vi.waitFor(() => expect(evs.some((e) => e.t === 'chat.received' && e.text === 'during outage')).toBe(true), { timeout: 10_000 });
  expect(await page.evaluate(() => (window as unknown as { sockets: unknown[] }).sockets.length)).toBe(2);
  expect(evs.filter((e) => e.t === 'engine.ready').length).toBeGreaterThanOrEqual(2); // после повторного init
  expect((await logOf(page)).filter((l) => l.startsWith('join'))).toHaveLength(5); // боты не пересоздавались
  expect(await page.locator('canvas').count()).toBe(canvases);
  expect(evs.filter((e) => e.t === 'bot.left')).toEqual([]);
  await page.close(); await h.close();
}, 20_000);

const toolTile = (state: 'running'): BrainToBody => ({ t: 'tile.upsert' as const, ts: 1, tile: { key: 'tool:t1', kind: 'Tool' as const, partial: false, order: 9, displayName: 'T1', role: 'tool' as const,
  props: { name: 'T1', capability: 'c', priceUsd: 0.001, state } } });
const init = fast.find((r) => (r.msg as BrainToBody).t === 'session.init')!.msg as BrainToBody;

it('tool.status доходит до плитки tool:<id> и после tool.bind', async (ctx) => {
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

it('повторный tool.knock, пока стук идёт, не даёт второго бота', async (ctx) => {
  if (!browser) return ctx.skip();
  const evs: BodyToBrain[] = [];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay: [], journal: () => undefined, onEvent: (_s, m) => evs.push(m) });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${h.port}/engine.html`);
  await vi.waitFor(() => expect(h.send('s1', init)).toBe(true));
  const knock = { t: 'tool.knock', ts: 1, toolId: 't1', capability: 'c', displayName: 'T1 · $0.0010', priceUsd: 0.001, p50Ms: 1 } as const;
  h.send('s1', knock); h.send('s1', knock);
  await vi.waitFor(() => expect(evs.some((e) => e.t === 'lobby.admitted')).toBe(true));
  await page.waitForTimeout(500); // реальное время: второй стук мог бы дойти
  expect(evs.filter((e) => e.t === 'lobby.admitted' || e.t === 'lobby.denied')).toHaveLength(1);
  await page.close(); await h.close();
}, 20_000);

it('tool.bind к ключу с view-ботом: view-бот уходит, участник ключа один (R-13)', async (ctx) => {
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
  // голос и события ключа идут через бота инструмента: speak → его голос, Mute/Kick несут key и toolId
  h.send('s1', { t: 'speak', ts: 1, key: 'host1', audioUrl: '/api/audio/h1', text: 'hi', durationMs: 1000 });
  await vi.waitFor(async () => expect(await logOf(page)).toContain('speak t1 /api/audio/h1'));
  h.send('s1', { t: 'speak.stop', ts: 1, key: 'host1' });
  await vi.waitFor(async () => expect(await logOf(page)).toContain('voice.stop t1'));
  await page.evaluate(() => (window as unknown as { mute(k: string, m: boolean): void }).mute('t1', true));
  await page.evaluate(() => (window as unknown as { kick(k: string): void }).kick('t1'));
  await vi.waitFor(() => expect(evs.filter((e) => e.t === 'tile.muted' || e.t === 'tile.kicked')).toMatchObject([{ t: 'tile.muted', key: 'host1', toolId: 't1', muted: true }, { t: 'tile.kicked', key: 'host1', toolId: 't1' }]));
  await page.close(); await h.close();
}, 20_000);

it('tile.remove привязанной плитки и tool.leave выводят tool-бота; metrics несёт frameMs', async (ctx) => {
  if (!browser) return ctx.skip();
  const evs: BodyToBrain[] = [];
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay: [], journal: () => undefined, onEvent: (_s, m) => evs.push(m) });
  const page = await browser.newPage();
  await page.clock.install(); // фейковые часы страницы: BADGE_MS проверяем перемоткой, не ожиданием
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
  await logOf(page); // круг до страницы: tool.leave по локальному сокету уже обработан
  await page.clock.fastForward(1400);
  expect(await leaves()).toEqual(['leave t1']); // бейдж показывается, бот ещё на месте
  await page.clock.fastForward(200);
  await vi.waitFor(async () => expect(await leaves()).toEqual(['leave t1', 'leave t2'])); // и уходит через 1,5 с (≤ 2 с)
  await vi.waitFor(() => expect(evs.filter((e) => e.t === 'metrics').length).toBeGreaterThan(0), { timeout: 5000 });
  const m = evs.find((e) => e.t === 'metrics') as { frameMs?: number };
  expect(m.frameMs).toBeGreaterThanOrEqual(0);
  expect(m.frameMs).toBeLessThan(1000);
  await page.close(); await h.close();
}, 20_000);

it('сокет закрыт кодом 4000 replaced → клиент не переподключается', async (ctx) => {
  if (!browser) return ctx.skip();
  const h = await startServer({ port: 0, staticDir: out, assetsDir: `${root}assets`, replay: [], journal: () => undefined });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${h.port}/engine.html`);
  const count = () => page.evaluate(() => (window as unknown as { sockets: unknown[] }).sockets.length);
  await vi.waitFor(async () => expect(await count()).toBe(1));
  // второй клиент только после OPEN первого: иначе сервер мог бы зарегистрировать их в другом порядке
  await vi.waitFor(async () => expect(await page.evaluate(() => (window as unknown as { sockets: WebSocket[] }).sockets[0]?.readyState)).toBe(WebSocket.OPEN));
  await page.evaluate(() => { new WebSocket(`ws://${location.host}/ws?session=s1&token=t`); }); // второй клиент вытесняет первого
  await page.waitForTimeout(1200); // реальное время: пауза первой попытки 250 мс
  expect(await count()).toBe(2);
  await page.close(); await h.close();
}, 20_000);

it('оператор: приветствие, опрос (нативный и запасной), ответы, реакции, human join/left без ботов', async (ctx) => {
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
    'say switchboard Type what you want to compare or plan. Admit or deny tools in the lobby. Mute a filter, kick a card.',
    'say switchboard Fail? Create a poll with options Yes / No, or just type one.']);
  await call('poll', 'switchboard', 'Museums'); // нативный ответ
  await call('chat', 'switchboard', 'no', false); // слово в чате при открытом vibe2
  await call('chat', 'switchboard', 'compare headphones', false); // не вариант — запрос
  await call('react', 'switchboard', '🔥');
  await call('part', 'switchboard', true, 'Alex');
  await call('part', 'switchboard', true, 'Bose QC Ultra'); // имя нашей плитки — не человек
  await call('part', 'switchboard', false, 'Alex');
  await vi.waitFor(() => expect(evs.filter((e) => e.t === 'human.left')).toHaveLength(1));
  expect(evs.filter((e) => e.t === 'poll.answered')).toMatchObject([{ pollKey: 'vibe', option: 'Museums', by: 'human' }, { pollKey: 'vibe2', option: 'No' }]);
  expect(evs.filter((e) => e.t === 'chat.received')).toMatchObject([{ text: 'compare headphones' }]);
  expect(evs.filter((e) => e.t === 'reaction')).toMatchObject([{ emoji: '🔥', from: 'human' }]);
  expect(evs.filter((e) => e.t === 'human.joined' || e.t === 'human.left').map((e) => e.t === 'human.joined' || e.t === 'human.left' ? [e.t, e.name] : 0)).toEqual([['human.joined', 'Alex'], ['human.left', 'Alex']]);
  await page.close(); await h.close();
}, 20_000);

it('mirror: настоящий dist/engine.html?mirror=1 без session показывает плитки и не входит ботами', async (ctx) => {
  if (!browser) return ctx.skip();
  const page = await browser.newPage();
  await page.goto(`http://localhost:${realHub.port}/engine.html?mirror=1`);
  await vi.waitFor(async () => expect(await page.locator('canvas').count()).toBeGreaterThanOrEqual(3), { timeout: 4_000 });
  expect(mirrorEvents.map((e) => e.t)).toContain('engine.ready');
  expect(mirrorEvents.filter((e) => e.t === 'bot.joined')).toEqual([]);
  await page.close();
}, 15_000);

it('шрифты плиток отдаются сервером по пути loadFonts как font/woff2', async () => {
  const r = await fetch(`http://localhost:${hub.port}/assets/fonts/inter-latin-700-normal.woff2`);
  expect([r.status, r.headers.get('content-type')]).toEqual([200, 'font/woff2']);
});

// сырой http.request: fetch сам нормализует `..` и скрыл бы обход
const rawStatus = (path: string) => new Promise<number>((ok, fail) => {
  request({ port: hub.port, path }, (r) => { r.resume(); ok(r.statusCode ?? 0); }).on('error', fail).end();
});
it('/assets/ не выпускает за пределы каталога', async () => {
  expect(await rawStatus('/assets/..%2feslint.config.js')).toBe(404);
  expect(await rawStatus('/assets/../eslint.config.js')).toBe(404);
});
