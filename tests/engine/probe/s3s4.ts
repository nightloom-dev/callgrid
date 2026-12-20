// Spikes S3–S4 (callgrid-7ab.7): lobby, bypass, Mute/Kick/Poll against the U1 stand (npm run jitsi:dev).
// Run: set -a; . .jitsi-dev/.env; JITSI_HOST=localhost:8000 node tests/engine/probe/s3s4.ts
// Lives in tests/, not src/: it takes JitsiAuth from launcher (INV-6 forbids that import for a module in src).
import { chromium, type Page } from '@playwright/test';
import { createJitsiAuth } from '../../../src/modules/launcher/index.ts';
import { installBotHelper, type BotOpts, type LogRow } from './s3s4-bot.ts';

const host = process.env.JITSI_HOST ?? 'localhost:8000';
const auth = createJitsiAuth({ appId: process.env.JWT_APP_ID ?? 'callgrid', secret: process.env.JWT_APP_SECRET ?? '', domain: 'meet.jitsi' });
const room = `s3s4-${Date.now().toString(36)}`;
const NAMES = ['Reddit · $0.0010 · ~1.2s', 'Maps · $0.0020 · ~2.0s', 'Web · $0.0005 · ~0.8s', 'Twitter · $0.0030 · ~3.1s'];
const out = process.env.OUT ?? '.longhaul/tmp';
const report: Record<string, unknown> = { room };

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});

async function botPage(): Promise<Page> {
  const p = await (await browser.newContext()).newPage();
  await p.goto(`http://${host}/static/close3.html`).catch(() => undefined); // any page on the same origin
  await p.addScriptTag({ url: `http://${host}/libs/lib-jitsi-meet.min.js` });
  await p.evaluate(installBotHelper);
  return p;
}
const start = (p: Page, o: Omit<BotOpts, 'room' | 'host'>) => p.evaluate((x) => (window as any).startBot(x), { ...o, room, host }); // eslint-disable-line @typescript-eslint/no-explicit-any
const act = (p: Page, name: string, fn: string, ...a: unknown[]) => p.evaluate(([n, f, args]) => (window as any).act(n, f, ...(args as unknown[])), [name, fn, a] as const); // eslint-disable-line @typescript-eslint/no-explicit-any
const logs = (p: Page, name: string) => p.evaluate((n) => (window as any).logs[n] as LogRow[], name); // eslint-disable-line @typescript-eslint/no-explicit-any
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const jwt = (role: Parameters<typeof auth.mint>[1], name: string) => auth.mint(room, role, name);

// Human: Jitsi web UI via JWT (moderator), for a screenshot of how knocks look.
const human = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
await human.goto(`http://${host}/${room}?jwt=${jwt('human', 'Judge')}`);
await wait(5000);

// Robot operator: lib-jitsi-meet with a moderator JWT, enables the lobby and does Admit/Deny.
const op = await botPage();
report.operator = await start(op, { name: 'op', jwt: jwt('operator', 'Operator'), displayName: 'Operator' });
try { report.enableLobby = await act(op, 'op', 'enableLobby'); } catch (e) { report.enableLobby = `error: ${String(e)}`; }
await wait(1500);

// S3: four knocks staggered by 400 ms.
const toolPages: Page[] = [];
const knocks: Record<string, unknown> = {};
for (const [i, n] of NAMES.entries()) {
  const tp = await botPage();
  toolPages.push(tp);
  knocks[n] = await start(tp, { name: `tool${i}`, jwt: jwt('tool', n), displayName: n });
  await wait(400);
}
report.knocks = knocks;
await wait(2000);
await human.screenshot({ path: `${out}/s3-four-knocks.png` });
report.operatorLobbyLog = (await logs(op, 'op')).filter((r) => r.ev.startsWith('LOBBY'));

// Admit tool0 and Deny tool1; measure Admit -> CONFERENCE_JOINED.
const lobbyIds = (report.operatorLobbyLog as LogRow[]).filter((r) => r.ev === 'LOBBY_USER_JOINED').map((r) => (r.a as string[])[0]);
const t0 = Date.now();
await act(op, 'op', 'lobbyApproveAccess', lobbyIds[0]).catch((e) => (report.admitError = String(e)));
await toolPages[0]!.waitForFunction(() => (window as any).logs.tool0.some((r: LogRow) => r.ev === 'CONFERENCE_JOINED'), null, { timeout: 5000 }).catch(() => (report.admitTimeout = true)); // eslint-disable-line @typescript-eslint/no-explicit-any
report.admitMs = Date.now() - t0;
await act(op, 'op', 'lobbyDenyAccess', lobbyIds[1]).catch((e) => (report.denyError = String(e)));
await wait(2000);
report.tool0 = await logs(toolPages[0]!, 'tool0');
report.tool1 = await logs(toolPages[1]!, 'tool1');

// Lobby bypass: view bot with a moderator JWT and quiet audio; then S4, Mute/Kick from a second moderator.
const view = await botPage();
const t1 = Date.now();
report.view = await start(view, { name: 'view', jwt: jwt('view', 'View Bot'), displayName: 'View Bot', silentAudio: true });
report.viewJoinMs = Date.now() - t1;
await wait(1500);
const viewId = (report.view as { id: string }).id;
await act(op, 'op', 'muteParticipant', viewId, 'audio').catch((e) => (report.muteError = String(e)));
await wait(1500);
report.viewAfterMute = (await logs(view, 'view')).filter((r) => r.ev === 'TRACK_MUTE_CHANGED');

// Poll: the operator creates it, tool0 (already in the room) answers.
try {
  report.pollsSupported = await op.evaluate(() => (window as any).bots.op.conf.getPolls()?.isSupported?.() === true); // eslint-disable-line @typescript-eslint/no-explicit-any
  await op.evaluate(() => { const p = (window as any).bots.op.conf.getPolls(); p.createPoll('p1', 'What do we visit?', [{ name: 'food' }, { name: 'museums' }, { name: 'nightlife' }]); }); // eslint-disable-line @typescript-eslint/no-explicit-any
  await wait(1500);
  await toolPages[0]!.evaluate(() => (window as any).bots.tool0.conf.getPolls().answerPoll('p1', [true, false, false])); // eslint-disable-line @typescript-eslint/no-explicit-any
  await wait(1500);
} catch (e) { report.pollError = String(e); }
report.opPollLog = (await logs(op, 'op')).filter((r) => r.ev.startsWith('POLL'));
await human.screenshot({ path: `${out}/s4-poll-human.png` });

await act(op, 'op', 'kickParticipant', viewId, 'probe').catch((e) => (report.kickError = String(e)));
await wait(1500);
report.viewAfterKick = (await logs(view, 'view')).filter((r) => r.ev === 'KICKED');

console.log(JSON.stringify(report, null, 2));
await browser.close();
