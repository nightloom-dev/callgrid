// e2e-live stand (shared by ac-*.spec.ts in e2e/live): server `--fake-llm --fake-monid`, headless engine,
// robot moderator (robot.html), engine WS log. Requires: `npm run jitsi:dev` (JWT secret: .jitsi-dev/.env or
// $JWT_APP_SECRET), `npm run build`, $JITSI_URL.
/* eslint-disable @typescript-eslint/no-explicit-any -- window.robot lives in the robot.html page (as in robot.ts) */
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';

export const JITSI = process.env.JITSI_URL ?? '';
export const QUERY = 'Compare Sony WH-1000XM5, AirPods Max and Bose QC Ultra'; // fixtures/llm/probe.jsonl → plan-0
export type Member = { id: string; name: string };
/** Engine WS message: `in` is Brain→Body, `out` is Body→Brain; `ts` is set by the sender, `at` is the moment in the test. */
export type Wire = { dir: 'in' | 'out'; at: number; t: string; ts: number } & Record<string, any>;

function secret(): string {
  if (process.env.JWT_APP_SECRET) return process.env.JWT_APP_SECRET;
  const env = readFileSync('.jitsi-dev/.env', 'utf8');
  return /^JWT_APP_SECRET=(.+)$/m.exec(env)?.[1] ?? '';
}

/** Call at the top of a spec file: serial, skip without $JITSI_URL, server in beforeAll (one session = one test per file). */
const freePort = () => new Promise<number>((ok) => {
  const s = createServer().listen(0, () => { const { port } = s.address() as { port: number }; s.close(() => ok(port)); });
});

/** Server `src/main.ts` on a free port (OS-assigned, so workers and parallel runs never collide); waits for the `ready` line on stdout. */
function boot(args: string[], env: Record<string, string>, ready: RegExp) {
  let server: ChildProcess | undefined;
  return {
    async start() {
      const port = await freePort();
      let out = '';
      server = spawn(process.execPath, ['src/main.ts', ...args], {
        env: { ...process.env, ...env, PORT: String(port), JITSI_URL: JITSI, JWT_APP_SECRET: secret() },
        stdio: ['ignore', 'pipe', 'inherit'],
      });
      const match = await new Promise<RegExpExecArray>((ok, fail) => {
        const t = setTimeout(() => fail(new Error(`server did not print links: ${out}`)), 15_000);
        server!.stdout!.on('data', (b: Buffer) => {
          out += b.toString();
          const m = ready.exec(out);
          if (m) { clearTimeout(t); ok(m); }
        });
      });
      return { port, match, out: () => out, pid: server.pid! };
    },
    // wait for exit: the next describe in the same file takes the same port
    async stop(sig: NodeJS.Signals = 'SIGTERM') { if (server?.kill(sig)) await new Promise((r) => server!.once('exit', r)); },
  };
}

/** `monid` is the fake Monid flag (`--fake-monid=<scenario>`); `llm: false` means live LLM; `env` adds server variables (limits §5.4). */
export function stand({ monid = '--fake-monid', llm = true, env = {} }: { monid?: string; llm?: boolean; env?: Record<string, string> } = {}) {
  test.describe.configure({ mode: 'serial' });
  test.skip(!JITSI, 'no $JITSI_URL (local Jitsi: npm run jitsi:dev)');
  const run = boot([...(llm ? ['--fake-llm'] : []), monid].filter(Boolean), env, /engine: (\S+)[\s\S]*human: +(\S+)/);
  let links: { engine: string; room: string; jwt: string };
  let port = 0;
  let out = () => '';
  test.beforeAll(async () => {
    const b = await run.start();
    port = b.port; out = b.out;
    const [, engine, human] = b.match;
    const u = new URL(human!);
    links = { engine: engine!, room: u.pathname.slice(1), jwt: u.searchParams.get('jwt') ?? '' };
  });
  test.afterAll(() => run.stop());

  return {
    llmCalls: () => out().split('fake-llm: stream').length - 1,
    /** Engine joined as operator, robot as moderator in the same room; `wire` keeps filling until the test ends. */
    async open(browser: Browser, robotInit?: () => void): Promise<{ engine: Page; robot: Page; wire: Wire[] }> {
      const debug = !!process.env.E2E_DEBUG;
      const wire: Wire[] = [];
      const engine = await (await browser.newContext()).newPage();
      engine.on('console', (m) => { if (debug) console.log('[engine]', m.type(), m.text().slice(0, 200)); });
      engine.on('pageerror', (e) => console.log('[engine] pageerror', e.message));
      engine.on('websocket', (ws) => {
        if (!ws.url().includes('/ws?session=')) return; // bot XMPP sockets are not our protocol
        const rec = (dir: Wire['dir']) => (f: { payload: string | Buffer }) => {
          const m = { dir, at: Date.now(), ...JSON.parse(String(f.payload)) } as Wire;
          wire.push(m);
          if (debug) console.log(`[ws${dir === 'in' ? '<' : '>'}]`, String(f.payload).slice(0, 300));
        };
        ws.on('framereceived', rec('in'));
        ws.on('framesent', rec('out'));
      });
      await engine.goto(links.engine);
      // engine.ready goes out in the same tick the operator subscribes to chat and participants: send earlier and the query is lost
      await expect.poll(() => wire.some((m) => m.t === 'engine.ready'), { timeout: 30_000 }).toBe(true);
      const robot = await (await browser.newContext()).newPage();
      robot.on('console', (m) => { if (debug) console.log('[robot]', m.type(), m.text().slice(0, 200)); });
      if (robotInit) await robot.addInitScript(robotInit); // before robot.html loads: WebRTC interception, in-page measurements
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
/** Robot moderator action (robot.ts): name is a substring of the name in the lobby or in the room. */
export const act = (p: Page, action: 'say' | 'admit' | 'deny' | 'mute' | 'kick' | 'answer', arg: string) =>
  p.evaluate(([a, x]) => (window as any).robot.api[a!](x), [action, arg]);
export const whisper = (p: Page, name: string, text: string) =>
  p.evaluate(([n, t]) => (window as any).robot.api.whisper(n, t), [name, text]);
/** Sends QUERY to chat; waits until all `names` (name substrings) knock in the lobby and returns the knock names. */
export async function ask(robot: Page, names: string[]): Promise<string[]> {
  await act(robot, 'say', QUERY);
  await expect.poll(async () => { const k = await knocking(robot); return names.every((n) => k.some((x) => x.includes(n))); },
    { timeout: 30_000, message: `did not knock: ${names.join(', ')}` }).toBe(true);
  return knocking(robot);
}
/** Monid Switchboard ticker lines, if `m` is its upsert. */
export const ticker = (m: Wire): string[] | undefined =>
  m.t === 'tile.upsert' && m.tile.key === 'switchboard' ? m.tile.props.ticker : undefined;
/** End of the program stream: host.end() leaves one last line in the ticker (for QUERY: `verdict = …`). */
export const streamEnd = (m: Wire) => ticker(m)?.length === 1 && /^verdict = /.test(ticker(m)![0]!);
/** Engine tile frames: key → canvas dataURL. */
export const frames = (p: Page) => p.evaluate(() =>
  Object.fromEntries([...document.querySelectorAll('canvas')].map((c) => [(c as HTMLCanvasElement).dataset.key, (c as HTMLCanvasElement).toDataURL()])));

/** Launcher (ENGINE_MODE=chromium, SPEC §6.5): the server starts the engine itself. Same signature as stand(); `env`: MAX_SESSIONS, SESSION_TTL_S… */
export function launcherStand(env: Record<string, string> = {}) {
  test.describe.configure({ mode: 'serial' });
  test.skip(!JITSI, 'no $JITSI_URL (local Jitsi: npm run jitsi:dev)');
  const run = boot(['--fake-llm', '--fake-monid'], { ...env, ENGINE_MODE: 'chromium' }, /launcher: (\S+)/);
  let b!: Awaited<ReturnType<typeof run.start>>;
  let humans!: Browser; // the judge's "clean browser"; the LNA feature (Chrome ≥ 14x) blocks ws://localhost from a page served via route.fulfill
  test.beforeAll(async () => {
    b = await run.start();
    humans = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks'] });
  });
  /** Engine Chromium: a direct child of the server (for the "engine crash" case). */
  const enginePids = () => spawnSync('ps', ['-o', 'pid=,args=', '--ppid', String(b.pid)], { encoding: 'utf8' }).stdout.split('\n')
    .filter((l) => /chrom/i.test(l) && !l.includes('--type=')).map((l) => Number(l.trim().split(/\s+/)[0]));
  // Playwright in the server catches SIGTERM and hangs with open contexts: finish Chromium and the server with SIGKILL
  test.afterAll(async () => { await humans.close(); for (const p of enginePids()) try { process.kill(p, 'SIGKILL'); } catch { /* already gone */ } await run.stop('SIGKILL'); });
  return {
    url: () => b.match[1]!,
    enginePids,
    /** Clean context → `/` → click "Start my call"; `t0` is the click moment, `url` is the Jitsi link (room and jwt). */
    async click(): Promise<{ page: Page; t0: number; url: Promise<string> }> {
      const ctx = await humans.newContext({ serviceWorkers: 'block' });
      // local stand: PUBLIC_URL=http://localhost:8000 puts `wss://http://…` in the room HTML config; fix the scheme (not needed on the VM, https)
      await ctx.route((u) => u.pathname.startsWith('/cg-'), async (r) => {
        const res = await r.fetch();
        await r.fulfill({ response: res, body: (await res.text()).replace('wss://http://', 'ws://').replace('https://http://', 'http://') });
      });
      const page = await ctx.newPage();
      await page.goto(b.match[1]!);
      // Jitsi strips the jwt from the URL right after load: take the link from the room page request
      const url = page.waitForRequest((r) => new URL(r.url()).pathname.startsWith('/cg-')).then((r) => r.url());
      const t0 = Date.now();
      await page.getByRole('button', { name: 'Start my call' }).click();
      return { page, t0, url };
    },
    /** Robot moderator in the human's room (JWT and room from the human's link). */
    async robot(browser: Browser, humanUrl: string): Promise<Page> {
      const u = new URL(humanUrl);
      const robot = await (await browser.newContext()).newPage();
      await robot.goto(`http://localhost:${b.port}/robot.html`);
      await robot.waitForFunction(() => (window as any).robot);
      await robot.evaluate((a) => (window as any).robot.start(a),
        { libUrl: `${JITSI}/libs/lib-jitsi-meet.min.js`, room: u.pathname.slice(1), jwt: u.searchParams.get('jwt') ?? '', name: 'Human' });
      return robot;
    },
  };
}

/** The human is already in the Jitsi conference (page `/<room>`): no prejoin, `APP.conference` joined. */
export const inRoom = (p: Page) => p.evaluate(() => !!(window as any).APP?.conference?.isJoined?.()).catch(() => false);
