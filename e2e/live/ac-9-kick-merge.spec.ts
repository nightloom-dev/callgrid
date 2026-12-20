// AC-9 (ACCEPTANCE.md), P0: Kick: a real mergeStatements on the --fake-llm recording. Kicking the "AirPods Max" card
// patches the program with `airpods = null` (visible in the Switchboard ticker), tile.remove goes to it only; other tiles
// neither leave nor rejoin (same participant id, no new bot.joined). A model patch ("add Sennheiser") is P1, not here.
import { expect, test } from '@playwright/test';
import { act, ask, members, stand, streamEnd, ticker } from './stand.ts';

const live = stand();

test('AC-9: card Kick: `= null` in the program, tile.remove only for it, others keep the same id', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  await ask(robot, ['Litescrape', 'Simple Free Tools']);
  await act(robot, 'admit', 'Litescrape');
  await act(robot, 'admit', 'Simple Free Tools');
  await expect.poll(() => wire.some(streamEnd), { timeout: 30_000, message: 'stream did not finish' }).toBe(true);
  await expect.poll(async () => {
    const names = (await members(robot)).map((m) => m.name);
    return names.some((n) => n.includes('AirPods')) && !names.some((n) => /^[🛒💬]/u.test(n));
  }, { timeout: 30_000, message: 'card did not join or tools did not leave' }).toBe(true);
  await robot.waitForTimeout(1_000); // last upserts with data

  const from = wire.length;
  const stay = (await members(robot)).filter((m) => !m.name.includes('AirPods')).map((m) => m.id).sort();
  await act(robot, 'kick', 'AirPods Max');
  await expect.poll(() => wire.slice(from).some((m) => m.t === 'tile.remove'), { timeout: 10_000 }).toBe(true);
  await robot.waitForTimeout(2_000); // check for late removes and rejoins
  const after = wire.slice(from);

  expect(after.filter((m) => m.t === 'tile.kicked').map((m) => m.key)).toEqual(['airpods-max']);
  expect(after.filter((m) => m.t === 'tile.remove').map(({ key, reason }) => ({ key, reason })))
    .toEqual([{ key: 'airpods-max', reason: 'kicked' }]);
  expect(after.flatMap((m) => ticker(m) ?? []), 'mergeStatements patch in the ticker').toContain('airpods = null');
  expect(after.filter((m) => m.t === 'bot.joined'), 'nobody rejoins').toEqual([]);
  expect((await members(robot)).map((m) => m.id).sort()).toEqual(stay);
});
