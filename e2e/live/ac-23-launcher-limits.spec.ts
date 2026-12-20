// AC-23 (ACCEPTANCE.md), P0: public launcher, limits and session end (SPEC §6.5; unit: tests/launcher/launcher.test.ts).
// MAX_SESSIONS limit: the third click sees "All rooms are busy, retrying…" and joins by itself once a session ends. TTL closes
// the session and frees the slot; so does an engine crash (SIGKILL of its Chromium). "Bots left the room" needs hzf.15 (TTL) and
// hzf.16 (engine crash). The manual part on the VM (unwinned) is not here.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { inRoom, launcherStand, members } from './stand.ts';

type Live = ReturnType<typeof launcherStand>;
const GRACE_MS = 15_000; // after the session ends (TTL or crash): launcher sweeper 2 s + bots leaving the room

/** Engine bots in the room (excluding the launcher human, who is 'You'), as seen by the robot moderator. */
const bots = async (robot: Page) => (await members(robot)).filter((m) => m.name !== 'You').map((m) => m.name);

/** Click → human in the room, robot alongside, operator present. */
async function join(live: Live, browser: Browser) {
  const { page, url, t0 } = await live.click();
  await expect.poll(() => inRoom(page), { timeout: 15_000 }).toBe(true);
  const robot = await live.robot(browser, await url);
  await expect.poll(async () => (await bots(robot)).some((n) => n.includes('Switchboard')), { timeout: 15_000, message: 'operator not in the room' }).toBe(true);
  return { page, robot, t0 };
}

test.describe('MAX_SESSIONS=2', () => {
  const live = launcherStand({ MAX_SESSIONS: '2', SESSION_TTL_S: '25' });

  test('AC-23: third session sees "All rooms are busy, retrying…" and joins by itself after sessions end', async () => {
    test.setTimeout(120_000);
    for (let i = 0; i < 2; i++) {
      const { page } = await live.click();
      await expect.poll(() => inRoom(page), { timeout: 15_000 }).toBe(true);
    }

    const c = await live.click();
    await expect(c.page.locator('#msg'), '"busy" page with auto-retry').toHaveText(/All rooms are busy, retrying/, { timeout: 10_000 });
    expect(await inRoom(c.page), 'while both slots are busy, the third is not in the room').toBe(false);
    // TTL (25 s) ends the first two sessions; the page auto-retry lets the third in by itself, no repeat click
    await expect.poll(() => inRoom(c.page), { timeout: 60_000, intervals: [500], message: 'third did not join by itself after the session ended' }).toBe(true);
  });
});

test.describe('SESSION_TTL_S: slot', () => {
  const live = launcherStand({ MAX_SESSIONS: '1', SESSION_TTL_S: '20' });

  test('AC-23: TTL ends the session: slot is free, the next click joins', async ({ browser }) => {
    test.setTimeout(120_000);
    const { t0 } = await join(live, browser);
    await new Promise((r) => setTimeout(r, Math.max(0, t0 + 20_000 + GRACE_MS - Date.now())));
    const next = await live.click();
    await expect.poll(() => inRoom(next.page), { timeout: 30_000, message: 'slot not freed after TTL' }).toBe(true);
  });
});

test.describe('SESSION_TTL_S: bots', () => {
  const live = launcherStand({ SESSION_TTL_S: '20' });

  test('AC-23: TTL closes the room: engine bots left within ≤ 15 s after TTL', async ({ browser }) => {
    test.setTimeout(240_000);
    const { robot, t0 } = await join(live, browser);
    await expect.poll(() => bots(robot), { timeout: 20_000 + GRACE_MS + 5_000 }).toEqual([]);
    expect(Date.now() - t0).toBeLessThanOrEqual(20_000 + GRACE_MS);
  });
});

test.describe('engine crash: slot', () => {
  const live = launcherStand({ MAX_SESSIONS: '1' });

  test('AC-23: engine Chromium killed: session ended, slot free', async ({ browser }) => {
    test.setTimeout(120_000);
    await join(live, browser);
    const pids = live.enginePids();
    expect(pids.length, 'engine Chromium found').toBeGreaterThan(0);
    for (const p of pids) process.kill(p, 'SIGKILL');
    // MAX_SESSIONS=1: a new click gets in only if the session ended and the slot was freed (the engine starts again)
    const next = await live.click();
    await expect.poll(() => inRoom(next.page), { timeout: 30_000, message: 'slot not freed after the crash' }).toBe(true);
  });
});

test.describe('engine crash: bots', () => {
  const live = launcherStand({ MAX_SESSIONS: '1' });

  test('AC-23: engine crash: no stale bots in the room within ≤ 15 s', async ({ browser }) => {
    test.setTimeout(120_000);
    const { robot } = await join(live, browser);
    for (const p of live.enginePids()) process.kill(p, 'SIGKILL');
    await expect.poll(() => bots(robot), { timeout: GRACE_MS, message: 'bots remained in the room after the engine crash' }).toEqual([]);
  });
});
