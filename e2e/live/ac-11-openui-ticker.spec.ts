// AC-11 (ACCEPTANCE.md, SPEC K7): visible OpenUI Lang: Switchboard props `ticker` hold the last program lines,
// ≥ 2 updates per second while streaming (--fake-llm, ~55 ms chunks); after a card Kick, the patch line.
// "Monospace ≥ 24 px in the frame" is not visible on the engine page (canvas; the font is set by tiles/switchboard.ts: MONO,
// MIN_PX), so it stays a manual frame check. Hoisting and partial are in ac-7, Kick patch/tile.remove in ac-9.
import { expect, test } from '@playwright/test';
import { act, ask, members, stand, streamEnd, ticker } from './stand.ts';

const live = stand();

test('AC-11: program ticker updates ≥ 2 times/s while streaming; after Kick, the patch line', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  await ask(robot, ['Litescrape', 'Simple Free Tools']);
  await act(robot, 'admit', 'Litescrape');
  await act(robot, 'admit', 'Simple Free Tools');
  await expect.poll(() => wire.some(streamEnd), { timeout: 30_000, message: 'stream did not finish' }).toBe(true);

  // ticker updates: Switchboard upserts whose ticker is non-empty and differs from the previous one
  const end = wire.find(streamEnd)!;
  const ups = wire.filter((m) => ticker(m)?.length && m.at <= end.at);
  const changes = ups.filter((m, i) => i === 0 || JSON.stringify(ticker(m)) !== JSON.stringify(ticker(ups[i - 1]!)));
  const secs = (end.at - changes[0]!.at) / 1000;
  const rate = (changes.length - 1) / secs;
  console.log(`ticker: ${changes.length} updates in ${secs.toFixed(2)} s = ${rate.toFixed(1)}/s`);
  expect(secs, 'stream lasts a noticeable time').toBeGreaterThan(1);
  expect(rate, 'ticker updates per second').toBeGreaterThanOrEqual(2);
  for (const m of changes) expect(ticker(m)!.length, 'ticker holds the last lines, not the whole program').toBeLessThanOrEqual(3);

  // after Kick, the patch line
  await expect.poll(async () => {
    const names = (await members(robot)).map((m) => m.name);
    return names.some((n) => n.includes('AirPods')) && !names.some((n) => /^[🛒💬]/u.test(n));
  }, { timeout: 30_000, message: 'card did not join or tools did not leave' }).toBe(true);
  await robot.waitForTimeout(1_000);
  const from = wire.length;
  await act(robot, 'kick', 'AirPods Max');
  await expect.poll(() => wire.slice(from).flatMap((m) => ticker(m) ?? []).some((l) => /^airpods = null$/.test(l)),
    { timeout: 10_000, message: 'no patch line in the ticker' }).toBe(true);
});
