// EngineHost on Playwright (SPEC §6.5): one warm Chromium per process; per session, a context + an engine.html page.
import { chromium } from 'playwright-core';
import type { Browser, BrowserContext } from 'playwright-core';
import type { EngineHost } from '../../contracts/index.ts';

const ARGS = [
  '--autoplay-policy=no-user-gesture-required',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
  '--use-fake-ui-for-media-stream',
];

export interface PlaywrightHostOpts {
  max: number; // MAX_SESSIONS
  executablePath?: string; // CHROMIUM_PATH
  /** The page closed or crashed without a kill: the session must end. */
  onGone(sessionId: string): void;
}

export function createPlaywrightHost(o: PlaywrightHostOpts): EngineHost & { close(): Promise<void>; warm(): Promise<void> } {
  let browser: Promise<Browser> | undefined;
  const live = new Map<string, BrowserContext>();
  const getBrowser = () => browser ??= chromium.launch({ args: ARGS, executablePath: o.executablePath }).then((b) => {
    b.on('disconnected', () => { browser = undefined; });
    return b;
  }, (e) => { browser = undefined; throw e; });

  const kill = async (id: string): Promise<void> => {
    const ctx = live.get(id);
    live.delete(id);
    await ctx?.close().catch(() => {});
  };

  return {
    async spawn(id, engineUrl) {
      const ctx = await (await getBrowser()).newContext({ permissions: ['microphone', 'camera'] });
      live.set(id, ctx);
      const page = await ctx.newPage();
      const gone = () => { if (live.get(id) === ctx) { void kill(id); o.onGone(id); } };
      page.on('crash', gone);
      page.on('close', gone);
      await page.goto(engineUrl, { waitUntil: 'commit' });
    },
    kill,
    async warm() { await getBrowser(); },
    capacity: () => Math.max(0, o.max - live.size),
    async close() {
      await Promise.all([...live.keys()].map(kill));
      await (await browser)?.close().catch(() => {});
    },
  };
}
