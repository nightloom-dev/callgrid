// AC-24 / SPEC §10: ключи не утекают в ответы /api/*, в dist/ и в .env.example; JWT живёт ≤ 15 мин.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import type { SessionHandle, Sessions } from '../../src/contracts/index.ts';
import { createJitsiAuth, createLauncher } from '../../src/modules/launcher/index.ts';

const SECRETS = Object.fromEntries(
  ['ANTHROPIC_API_KEY', 'MONID_API_KEY', 'JWT_APP_SECRET', 'ENGINE_TOKEN_SECRET'].map((k) => [k, `label-${k.toLowerCase()}-${randomUUID()}`]),
) as Record<string, string>;
const jwtSecret = SECRETS.JWT_APP_SECRET!;
const labels = Object.values(SECRETS);
const KEY_PREFIXES = ['sk-ant-', 'monid_live_'];

let srv: Server;
let stop: () => void;
let base: string;
beforeAll(async () => {
  Object.assign(process.env, SECRETS);
  const sessions: Sessions = {
    create: () => ({ id: 's1', room: 'cg-abc123', engineToken: 'tok', ready: Promise.resolve() }) as SessionHandle,
    get: () => undefined,
    end() {},
  };
  const l = createLauncher({
    sessions,
    host: { async spawn() {}, async kill() {}, capacity: () => 9 },
    auth: createJitsiAuth({ appId: 'app', secret: jwtSecret, domain: 'j.test' }),
    jitsiUrl: 'https://j.test/',
    engineUrl: () => 'http://localhost:1',
    maxSessions: 2,
    ttlMs: 600_000,
  });
  stop = l.dispose;
  srv = createServer((req, res) => { if (!l.handle(req, res)) res.writeHead(404).end('not found'); });
  await new Promise<void>((r) => srv.listen(0, r));
  base = `http://localhost:${(srv.address() as { port: number }).port}`;
});
afterAll(() => { srv?.close(); stop?.(); });

const leaks = (s: string) => [...labels, ...KEY_PREFIXES].filter((m) => s.includes(m));

it('ответы GET / и /api/* не содержат секретов', async () => {
  for (const [path, init] of [['/', undefined], ['/api/sessions', { method: 'POST' }], ['/api/sessions', undefined], ['/api/nope', undefined]] as const) {
    const r = await fetch(base + path, init);
    const text = await r.text();
    expect(leaks(text + JSON.stringify([...r.headers])), `${init?.method ?? 'GET'} ${path}`).toEqual([]);
  }
});

it('dist/ не содержит ключей', () => {
  execFileSync('node', ['scripts/build.mjs'], { stdio: 'pipe', env: process.env });
  const files = readdirSync('dist', { recursive: true, withFileTypes: true }).filter((e) => e.isFile());
  expect(files.length).toBeGreaterThan(0);
  for (const f of files) {
    expect(leaks(readFileSync(`${f.parentPath}/${f.name}`, 'utf8')), f.name).toEqual([]);
  }
}, 60_000);

it('.env.example — только имена (DO_NOT_TRACK=1 не секрет)', () => {
  const lines = readFileSync('.env.example', 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  expect(lines.length).toBeGreaterThan(0);
  for (const l of lines) expect(l, l).toMatch(/^(DO_NOT_TRACK=1|[A-Z][A-Z0-9_]*=)$/);
});

it('JWT Jitsi живёт ≤ 15 мин', () => {
  const now = 1_800_000_000_000;
  const jwt = createJitsiAuth({ appId: 'app', secret: jwtSecret, domain: 'j.test', now: () => now }).mint('cg-abc123', 'human', 'u');
  const { exp } = JSON.parse(Buffer.from(jwt.split('.')[1]!, 'base64url').toString()) as { exp: number };
  expect(exp - now / 1000).toBeGreaterThan(0);
  expect(exp - now / 1000).toBeLessThanOrEqual(900);
});
