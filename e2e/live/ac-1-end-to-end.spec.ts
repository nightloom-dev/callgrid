// AC-1 (ACCEPTANCE.md): сквозной путь на записях в локальном Jitsi.
// Нужны: `npm run jitsi:dev` (секрет JWT — .jitsi-dev/.env или $JWT_APP_SECRET), `node scripts/build.mjs`, $JITSI_URL.
// Человек — robot-модератор (robot.html): пишет запрос в чат, делает Admit, Mute, Kick.
/* eslint-disable @typescript-eslint/no-explicit-any -- window.robot живёт в странице robot.html (как в robot.ts) */
import { expect, test, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';

const JITSI = process.env.JITSI_URL ?? '';
const QUERY = 'Сравни Sony WH-1000XM5, AirPods Max и Bose QC Ultra'; // fixtures/llm/probe.jsonl → plan-0
const PORT = 4700 + Math.floor(Math.random() * 200);
type Member = { id: string; name: string };

function secret(): string {
  if (process.env.JWT_APP_SECRET) return process.env.JWT_APP_SECRET;
  const env = readFileSync('.jitsi-dev/.env', 'utf8');
  return /^JWT_APP_SECRET=(.+)$/m.exec(env)?.[1] ?? '';
}

test.describe.configure({ mode: 'serial' });
test.skip(!JITSI, 'нет $JITSI_URL (локальный Jitsi: npm run jitsi:dev)');

let server: ChildProcess;
let out = ''; // stdout сервера: ссылки и строки «fake-llm: stream» (по одной на вызов LLM)
const llmCalls = () => out.split('fake-llm: stream').length - 1;
let links: { engine: string; room: string; jwt: string };

test.beforeAll(async () => {
  server = spawn(process.execPath, ['src/main.ts', '--fake-llm', '--fake-monid'], {
    env: { ...process.env, PORT: String(PORT), JITSI_URL: JITSI, JWT_APP_SECRET: secret() },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  links = await new Promise((ok, fail) => {
    const t = setTimeout(() => fail(new Error(`сервер не напечатал ссылки: ${out}`)), 15_000);
    server.stdout!.on('data', (b: Buffer) => {
      out += b.toString();
      const engine = /engine: (\S+)/.exec(out)?.[1];
      const human = /human: +(\S+)/.exec(out)?.[1];
      if (!engine || !human) return;
      clearTimeout(t);
      const u = new URL(human);
      ok({ engine, room: u.pathname.slice(1), jwt: u.searchParams.get('jwt') ?? '' });
    });
  });
});

test.afterAll(() => { server?.kill(); });

const members = (p: Page) => p.evaluate(() => (window as any).robot.api.members() as Member[]);
const knocking = (p: Page) => p.evaluate(() => (window as any).robot.api.knocking() as string[]);
const frames = (p: Page) => p.evaluate(() =>
  Object.fromEntries([...document.querySelectorAll('canvas')].map((c) => [(c as HTMLCanvasElement).dataset.key, (c as HTMLCanvasElement).toDataURL()])));

test('AC-1: стук с ценой, Admit, ≥ 3 плитки по ходу, Mute, Kick', async ({ browser }) => {
  test.setTimeout(120_000);
  const engine = await (await browser.newContext()).newPage();
  engine.on('console', (m) => { if (process.env.E2E_DEBUG) console.log('[engine]', m.type(), m.text().slice(0, 200)); });
  if (process.env.E2E_DEBUG) engine.on('websocket', (ws) => { if (!ws.url().includes('xmpp')) { ws.on('framesent', (f) => console.log('[ws>]', String(f.payload).slice(0, 160))); ws.on('framereceived', (f) => console.log('[ws<]', String(f.payload).slice(0, 2000))); } });
  engine.on('pageerror', (e) => console.log('[engine] pageerror', e.message));
  // engine.ready уходит в том же такте, где оператор подписывается на чат и участников: раньше — запрос потеряется
  const ready = new Promise<void>((ok) => engine.on('websocket', (ws) => ws.on('framesent', (f) => { if (String(f.payload).includes('"engine.ready"')) ok(); })));
  await engine.goto(links.engine);
  await ready;
  const robot = await (await browser.newContext()).newPage();
  robot.on('console', (m) => { if (process.env.E2E_DEBUG) console.log('[robot]', m.type(), m.text().slice(0, 200)); });
  await robot.goto(`http://localhost:${PORT}/robot.html`);
  await robot.waitForFunction(() => (window as any).robot);
  await robot.evaluate((a) => (window as any).robot.start(a),
    { libUrl: `${JITSI}/libs/lib-jitsi-meet.min.js`, room: links.room, jwt: links.jwt, name: 'Human' });
  expect((await members(robot)).map((m) => m.name).join(', ')).toContain('Switchboard');
  const before = new Set((await members(robot)).map((m) => m.id));

  await robot.evaluate((q) => (window as any).robot.api.say(q), QUERY);
  await expect.poll(async () => (await knocking(robot)).join(' | '), { timeout: 30_000 }).toMatch(/\$\d/);
  const knock = (await knocking(robot)).find((n) => /\$\d/.test(n))!;
  console.log('стук:', knock, '| все:', await knocking(robot));

  // Admit; плитки входят по мере statement'ов — каждую новую фиксируем с моментом появления
  const name = knock.split(' · ')[0]!;
  await robot.evaluate((n) => (window as any).robot.api.admit(n), name);
  const opinions = (await knocking(robot)).find((n) => n.startsWith('💬'))!.split(' · ')[0]!; // мнения — чтобы Mute было что пересчитать
  await robot.evaluate((n) => (window as any).robot.api.admit(n), opinions);
  const seen = new Map<string, { name: string; at: number }>();
  const t0 = Date.now();
  while (Date.now() - t0 < 40_000) {
    for (const m of await members(robot)) if (!before.has(m.id) && !seen.has(m.id)) seen.set(m.id, { name: m.name, at: Date.now() - t0 });
    if (seen.size >= 3 && Date.now() - Math.max(...[...seen.values()].map((s) => s.at)) - t0 > 5_000) break;
    await robot.waitForTimeout(100);
  }
  console.log('вошли:', [...seen.values()]);
  const tiles = [...seen.values()].filter((s) => !s.name.includes(name) && !s.name.includes(opinions));
  expect(tiles.length).toBeGreaterThanOrEqual(3);
  expect(new Set(tiles.map((s) => s.at)).size, 'плитки вошли не разом').toBeGreaterThan(1);

  // Mute FilterToggle: инструменты ушли, кадр баров устоялся — после Mute бары перерисованы без LLM
  await expect.poll(async () => (await members(robot)).filter((m) => /^[🛒💬]/u.test(m.name)).length, { timeout: 30_000 }).toBe(0);
  await robot.waitForTimeout(2_000);
  const bars = (await frames(engine)).bars;
  expect(bars, 'кадр BarChart').toBeTruthy();
  const calls = llmCalls();
  expect(calls, 'LLM вызывалась до Mute').toBeGreaterThan(0);
  await robot.evaluate(() => (window as any).robot.api.mute('Reddit')); // FilterToggle «Отзывы Reddit» (plan-0); 💬-инструменты уже ушли
  await expect.poll(async () => (await frames(engine)).bars !== bars, { timeout: 10_000, message: 'Mute не пересчитал бары' }).toBe(true);
  await robot.waitForTimeout(1_000);
  expect(llmCalls(), 'Mute пересчитал без вызова LLM').toBe(calls);

  // Kick карточки: уходит только она
  const stay = (await members(robot)).filter((m) => !m.name.includes('AirPods')).map((m) => m.id);
  await robot.evaluate(() => (window as any).robot.api.kick('AirPods Max'));
  await expect.poll(async () => (await members(robot)).some((m) => m.name.includes('AirPods')), { timeout: 10_000 }).toBe(false);
  await robot.waitForTimeout(2_000);
  expect((await members(robot)).map((m) => m.id).sort()).toEqual(stay.sort());
});
