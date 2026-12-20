// Spikes S1-S2 without Jitsi: node src/modules/engine/probe/run.ts [bots=8] [seconds=60]
// S8: third argument `anim` - animated tiles; the summary gets frozen windows and a CPU/RSS series every 30 s
// Against live Jitsi (meet.jit.si, VM, U1 stand): ... run.ts --jitsi https://<host> --room <name> [bots=8] [seconds=60]
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { jitsiConfig } from '../jitsi-config.ts';

const { values: opt, positionals } = parseArgs({ allowPositionals: true, options: { jitsi: { type: 'string' }, room: { type: 'string' } } });
const n = Number(positionals[0] ?? 8);
const secs = Number(positionals[1] ?? 60);
const anim = positionals[2] === 'anim';
const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
if (opt.jitsi && !opt.room) throw new Error('--jitsi requires --room <name>');

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const cdp = await browser.newBrowserCDPSession();
const page = await browser.newPage();
const joinMs = 20_000;
let joins: { bot: number; joined: boolean; participantId?: string; error?: string }[] | undefined;
if (opt.jitsi) {
  // the page is served from the host origin (otherwise Jitsi may reject the websocket); lib-jitsi-meet loads from the host itself
  const base = new URL(opt.jitsi).origin;
  await page.route(`${base}/__probe/**`, (r) => {
    const name = new URL(r.request().url()).pathname;
    if (name.endsWith('/counter.js')) return r.fulfill({ contentType: 'text/javascript', body: read('./counter.js') });
    if (name.endsWith('/jitsi-join.js')) return r.fulfill({ contentType: 'text/javascript', body: stripTypeScriptTypes(read('../jitsi-join.ts')) });
    return r.fulfill({ contentType: 'text/html', body: read('./jitsi.html').replace('src="/libs/', `src="${base}/libs/`) });
  });
  await page.goto(`${base}/__probe/`);
  await page.waitForFunction('window.ready === true');
  const args = [jitsiConfig(opt.jitsi, opt.room!), opt.room, n, joinMs].map((a) => JSON.stringify(a)).join(',');
  joins = await page.evaluate(`window.start(${args})`);
} else {
  await page.route('http://localhost/**', (r) =>
    r.request().url().endsWith('/counter.js')
      ? r.fulfill({ contentType: 'text/javascript', body: read('./counter.js') })
      : r.fulfill({ contentType: 'text/html', body: read('./probe.html') }));
  await page.goto(`http://localhost/?n=${n}${anim ? '&anim=1' : ''}`);
  await page.waitForFunction('window.ready === true');
}
await (await browser.newPage()).bringToFront(); // in headless this does not take focus away: state goes into the summary
const focus = await page.evaluate(() => ({ visibility: document.visibilityState, hasFocus: document.hasFocus() }));

const joinedIdx = joins ? joins.filter((j) => j.joined).map((j) => j.bot) : [];
const frames = async (): Promise<number[]> =>
  joins ? ((await page.evaluate('window.outbound()')) as { framesSent: number }[]).map((o) => o.framesSent) : page.evaluate('window.framesDecoded()');
const cpuSec = async () => {
  const { processInfo } = (await cdp.send('SystemInfo.getProcessInfo')) as { processInfo: { id: number; type: string; cpuTime: number }[] };
  return { total: processInfo.reduce((s, p) => s + p.cpuTime, 0), root: processInfo.find((p) => p.type === 'browser')?.id };
};
const rssMb = (root: number | undefined) => {
  const rows = execFileSync('ps', ['-eo', 'pid=,ppid=,rss=']).toString().trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
  const tree = new Set([root]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [pid, ppid] of rows) if (!tree.has(pid) && tree.has(ppid)) {
        tree.add(pid);
        grew = true;
      }
  }
  return rows.reduce((s, [pid, , rss]) => s + (tree.has(pid) ? (rss ?? 0) : 0), 0) / 1024;
};

const noBots = joins && joinedIdx.length === 0; // nobody to send frames: report right away
await new Promise((r) => setTimeout(r, noBots ? 0 : 5000)); // codec warm-up
const f0 = await frames();
const c0 = await cpuSec();
const t0 = Date.now();
let peakMb = 0;
// 5 s window: a tile is frozen if it has < 5 decoded frames in the window (normal is ~75)
let frozenWindows = 0, minWindowFrames = Infinity, fw = await frames(), cw = c0, tw = t0;
const frozenAt: { t: number; wall: number; w: number }[] = [];
const series: { t: number; cpu: number; rssMb: number }[] = [];
for (let i = 1; i <= (noBots ? 0 : secs); i++) {
  await new Promise((r) => setTimeout(r, 1000));
  const rss = rssMb(c0.root);
  peakMb = Math.max(peakMb, rss);
  if (i % 5 === 0) {
    const f = await frames();
    const w = Math.min(...f.map((v, k) => v - (fw[k] ?? 0)));
    minWindowFrames = Math.min(minWindowFrames, w);
    if (w < 5) {
      frozenWindows++;
      frozenAt.push({ t: i, wall: +((Date.now() - t0) / 1000).toFixed(0), w });
    }
    fw = f;
    if (i % 30 === 0) {
      const c = await cpuSec();
      series.push({ t: i, cpu: +((c.total - cw.total) / ((Date.now() - tw) / 1000)).toFixed(2), rssMb: Math.round(rss) });
      cw = c;
      tw = Date.now();
    }
  }
}
const dt = (Date.now() - t0) / 1000 || 1;
const f1 = await frames();
const c1 = await cpuSec();
const fps = f1.map((f, i) => +((f - (f0[i] ?? 0)) / dt).toFixed(1));
const report = joins && joins.map((j) => ({ ...j, ...(j.joined ? { fps: fps[j.bot] } : {}) }));
console.log(JSON.stringify({ ...focus, bots: n, ...(report && { joined: joinedIdx.length, failed: n - joinedIdx.length, perBot: report }), secs: dt, fps, minFps: Math.min(...fps), cpuCores: +((c1.total - c0.total) / dt).toFixed(2), peakRssMb: Math.round(peakMb), frozenWindows, frozenAt, minWindowFrames, series }));
await browser.close();
