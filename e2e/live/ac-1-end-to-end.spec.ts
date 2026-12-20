// AC-1 (ACCEPTANCE.md): end-to-end path on recordings in local Jitsi. Stand and run requirements: stand.ts.
// The human is the robot moderator (robot.html): types the query in chat, does Admit, Mute, Kick.
import { expect, test } from '@playwright/test';
import { act, frames, knocking, members, QUERY, stand } from './stand.ts';

const live = stand();

test('AC-1: knock with price, Admit, ≥ 3 tiles as it streams, Mute, Kick', async ({ browser }) => {
  test.setTimeout(120_000);
  const { engine, robot } = await live.open(browser);
  expect((await members(robot)).map((m) => m.name).join(', ')).toContain('Switchboard');
  const before = new Set((await members(robot)).map((m) => m.id));

  await act(robot, 'say', QUERY);
  await expect.poll(async () => (await knocking(robot)).join(' | '), { timeout: 30_000 }).toMatch(/\$\d/);
  const knock = (await knocking(robot)).find((n) => /\$\d/.test(n))!;
  console.log('knock:', knock, '| all:', await knocking(robot));

  // Admit; tiles join as statements arrive; record each new one with the time it appeared
  const name = knock.split(' · ')[0]!;
  await act(robot, 'admit', name);
  const opinions = (await knocking(robot)).find((n) => n.startsWith('💬'))!.split(' · ')[0]!; // opinions, so Mute has something to recompute
  await act(robot, 'admit', opinions);
  const seen = new Map<string, { name: string; at: number }>();
  const t0 = Date.now();
  while (Date.now() - t0 < 40_000) {
    for (const m of await members(robot)) if (!before.has(m.id) && !seen.has(m.id)) seen.set(m.id, { name: m.name, at: Date.now() - t0 });
    if (seen.size >= 3 && Date.now() - Math.max(...[...seen.values()].map((s) => s.at)) - t0 > 5_000) break;
    await robot.waitForTimeout(100);
  }
  console.log('joined:', [...seen.values()]);
  const tiles = [...seen.values()].filter((s) => !s.name.includes(name) && !s.name.includes(opinions));
  expect(tiles.length).toBeGreaterThanOrEqual(3);
  expect(new Set(tiles.map((s) => s.at)).size, 'tiles did not join all at once').toBeGreaterThan(1);

  // Mute FilterToggle: tools have left, the bars frame has settled; after Mute the bars are redrawn without the LLM
  await expect.poll(async () => (await members(robot)).filter((m) => /^[🛒💬]/u.test(m.name)).length, { timeout: 30_000 }).toBe(0);
  await robot.waitForTimeout(2_000);
  const bars = (await frames(engine)).bars;
  expect(bars, 'BarChart frame').toBeTruthy();
  const calls = live.llmCalls();
  expect(calls, 'LLM was called before Mute').toBeGreaterThan(0);
  await act(robot, 'mute', 'Reddit'); // FilterToggle "Reddit reviews" (plan-0); 💬 tools have already left
  await expect.poll(async () => (await frames(engine)).bars !== bars, { timeout: 10_000, message: 'Mute did not recompute the bars' }).toBe(true);
  await robot.waitForTimeout(1_000);
  expect(live.llmCalls(), 'Mute recomputed without an LLM call').toBe(calls);

  // Kick a card: only that card leaves
  const stay = (await members(robot)).filter((m) => !m.name.includes('AirPods')).map((m) => m.id);
  await act(robot, 'kick', 'AirPods Max');
  await expect.poll(async () => (await members(robot)).some((m) => m.name.includes('AirPods')), { timeout: 10_000 }).toBe(false);
  await robot.waitForTimeout(2_000);
  expect((await members(robot)).map((m) => m.id).sort()).toEqual(stay.sort());
});
