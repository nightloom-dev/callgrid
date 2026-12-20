// Стенд e2e-live (общий для ac-*.spec.ts в e2e/live): сервер `--fake-llm --fake-monid`, движок headless,
// robot-модератор (robot.html), журнал WS движка. Нужны: `npm run jitsi:dev` (секрет JWT — .jitsi-dev/.env или
// $JWT_APP_SECRET), `npm run build`, $JITSI_URL.
/* eslint-disable @typescript-eslint/no-explicit-any -- window.robot живёт в странице robot.html (как в robot.ts) */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';

export const JITSI = process.env.JITSI_URL ?? '';
export const QUERY = 'Сравни Sony WH-1000XM5, AirPods Max и Bose QC Ultra'; // fixtures/llm/probe.jsonl → plan-0
export type Member = { id: string; name: string };
/** Сообщение WS движка: `in` — Brain→Body, `out` — Body→Brain; `ts` ставит отправитель, `at` — момент в тесте. */
export type Wire = { dir: 'in' | 'out'; at: number; t: string; ts: number } & Record<string, any>;

function secret(): string {
  if (process.env.JWT_APP_SECRET) return process.env.JWT_APP_SECRET;
  const env = readFileSync('.jitsi-dev/.env', 'utf8');
  return /^JWT_APP_SECRET=(.+)$/m.exec(env)?.[1] ?? '';
}

/** Вызов в начале spec-файла: serial, skip без $JITSI_URL, сервер на beforeAll (одна сессия — один тест на файл). */
const freePort = () => new Promise<number>((ok) => {
  const s = createServer().listen(0, () => { const { port } = s.address() as { port: number }; s.close(() => ok(port)); });
});

/** `monid` — флаг фейка Monid (`--fake-monid=<сценарий>`); `llm: false` — живой LLM; `env` — доп. переменные сервера (лимиты §5.4). */
export function stand({ monid = '--fake-monid', llm = true, env = {} }: { monid?: string; llm?: boolean; env?: Record<string, string> } = {}) {
  test.describe.configure({ mode: 'serial' });
  test.skip(!JITSI, 'нет $JITSI_URL (локальный Jitsi: npm run jitsi:dev)');
  let port = 0; // свободный порт от ОС: не сталкиваются ни воркеры Playwright, ни параллельные прогоны
  let server: ChildProcess | undefined;
  let out = ''; // stdout сервера: ссылки и строки «fake-llm: stream» (по одной на вызов LLM)
  let links: { engine: string; room: string; jwt: string };

  test.beforeAll(async () => {
    port = await freePort();
    server = spawn(process.execPath, ['src/main.ts', ...(llm ? ['--fake-llm'] : []), monid], {
      env: { ...process.env, ...env, PORT: String(port), JITSI_URL: JITSI, JWT_APP_SECRET: secret() },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    links = await new Promise((ok, fail) => {
      const t = setTimeout(() => fail(new Error(`сервер не напечатал ссылки: ${out}`)), 15_000);
      server!.stdout!.on('data', (b: Buffer) => {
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
  // ждём выхода: следующий describe того же файла берёт тот же порт
  test.afterAll(async () => { if (server?.kill()) await new Promise((r) => server!.once('exit', r)); });

  return {
    llmCalls: () => out.split('fake-llm: stream').length - 1,
    /** Движок вошёл оператором, robot — модератором в той же комнате; `wire` пополняется до конца теста. */
    async open(browser: Browser, robotInit?: () => void): Promise<{ engine: Page; robot: Page; wire: Wire[] }> {
      const debug = !!process.env.E2E_DEBUG;
      const wire: Wire[] = [];
      const engine = await (await browser.newContext()).newPage();
      engine.on('console', (m) => { if (debug) console.log('[engine]', m.type(), m.text().slice(0, 200)); });
      engine.on('pageerror', (e) => console.log('[engine] pageerror', e.message));
      engine.on('websocket', (ws) => {
        if (!ws.url().includes('/ws?session=')) return; // XMPP-сокеты ботов — не наш протокол
        const rec = (dir: Wire['dir']) => (f: { payload: string | Buffer }) => {
          const m = { dir, at: Date.now(), ...JSON.parse(String(f.payload)) } as Wire;
          wire.push(m);
          if (debug) console.log(`[ws${dir === 'in' ? '<' : '>'}]`, String(f.payload).slice(0, 300));
        };
        ws.on('framereceived', rec('in'));
        ws.on('framesent', rec('out'));
      });
      await engine.goto(links.engine);
      // engine.ready уходит в том же такте, где оператор подписывается на чат и участников: раньше — запрос потеряется
      await expect.poll(() => wire.some((m) => m.t === 'engine.ready'), { timeout: 30_000 }).toBe(true);
      const robot = await (await browser.newContext()).newPage();
      robot.on('console', (m) => { if (debug) console.log('[robot]', m.type(), m.text().slice(0, 200)); });
      if (robotInit) await robot.addInitScript(robotInit); // до загрузки robot.html: перехват WebRTC, замеры в странице
      await robot.goto(`http://localhost:${port}/robot.html`);
      await robot.waitForFunction(() => (window as any).robot);
      await robot.evaluate((a) => (window as any).robot.start(a),
        { libUrl: `${JITSI}/libs/lib-jitsi-meet.min.js`, room: links.room, jwt: links.jwt, name: 'Human' });
      return { engine, robot, wire };
    },
  };
}

export const members = (p: Page) => p.evaluate(() => (window as any).robot.api.members() as Member[]);
export const knocking = (p: Page) => p.evaluate(() => (window as any).robot.api.knocking() as string[]);
/** Действие robot-модератора (robot.ts): имя — подстрока имени в лобби или в комнате. */
export const act = (p: Page, action: 'say' | 'admit' | 'deny' | 'mute' | 'kick' | 'answer', arg: string) =>
  p.evaluate(([a, x]) => (window as any).robot.api[a!](x), [action, arg]);
/** Запрос QUERY в чат; ждёт, пока в лобби стучатся все `names` (подстроки имён), и отдаёт имена стуков. */
export async function ask(robot: Page, names: string[]): Promise<string[]> {
  await act(robot, 'say', QUERY);
  await expect.poll(async () => { const k = await knocking(robot); return names.every((n) => k.some((x) => x.includes(n))); },
    { timeout: 30_000, message: `не постучались: ${names.join(', ')}` }).toBe(true);
  return knocking(robot);
}
/** Строки бегущей ленты Monid Switchboard, если `m` — её upsert. */
export const ticker = (m: Wire): string[] | undefined =>
  m.t === 'tile.upsert' && m.tile.key === 'switchboard' ? m.tile.props.ticker : undefined;
/** Конец стрима программы: host.end() оставляет в ленте одну последнюю строку (для QUERY — `verdict = …`). */
export const streamEnd = (m: Wire) => ticker(m)?.length === 1 && /^verdict = /.test(ticker(m)![0]!);
/** Кадры плиток движка: key → dataURL canvas. */
export const frames = (p: Page) => p.evaluate(() =>
  Object.fromEntries([...document.querySelectorAll('canvas')].map((c) => [(c as HTMLCanvasElement).dataset.key, (c as HTMLCanvasElement).toDataURL()])));
