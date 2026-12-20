// AC-5 (ACCEPTANCE.md), P0: "Judge on their own in ≤ 15 s", local part: clean browser → launcher `/` → "Start my call" →
// human in the room within ≤ 15 s (no prejoin), operator present, Admit/Mute/Kick work. "On the VM" and phone are manual.
// In the launcher the engine lives in the server Chromium and its WS is not visible from here: "human in the room" is APP.conference.isJoined()
// on the Jitsi page (the engine sends human.joined on this event); room members and actions go through the robot moderator.
import { expect, test } from '@playwright/test';
import { act, ask, inRoom, launcherStand, members } from './stand.ts';

const live = launcherStand();

test('AC-5: click "Start my call" → in the room within ≤ 15 s without prejoin; operator, Admit, Mute, Kick', async ({ browser }) => {
  test.setTimeout(120_000);
  const { page, t0, url } = await live.click();
  await expect.poll(() => inRoom(page), { timeout: 15_000, intervals: [100], message: 'human not in the room within 15 s' }).toBe(true);
  const took = Date.now() - t0;
  console.log('click → in room:', took, 'ms');
  expect(took).toBeLessThanOrEqual(15_000);
  await expect(page.getByTestId('prejoin.joinMeeting'), 'no prejoin screen').toHaveCount(0);

  const robot = await live.robot(browser, await url);
  await expect.poll(async () => (await members(robot)).some((m) => m.name.includes('Switchboard')),
    { timeout: 15_000, message: 'operator not in the room' }).toBe(true);

  // Admit both knocks → program stream → tiles; Mute and Kick one tile
  await ask(robot, ['Litescrape', 'Simple Free Tools']);
  await act(robot, 'admit', 'Litescrape');
  await act(robot, 'admit', 'Simple Free Tools');
  await expect.poll(async () => (await members(robot)).some((m) => m.name.includes('AirPods')), { timeout: 40_000, message: 'tiles did not join after Admit' }).toBe(true);
  await robot.waitForTimeout(2_000);
  await act(robot, 'mute', 'AirPods Max'); // throws if the tile is missing
  await act(robot, 'kick', 'AirPods Max');
  await expect.poll(async () => (await members(robot)).some((m) => m.name.includes('AirPods Max')), { timeout: 10_000 }).toBe(false);
  expect((await members(robot)).some((m) => m.name.includes('Switchboard')), 'operator stayed').toBe(true);
});
