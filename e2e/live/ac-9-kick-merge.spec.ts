// AC-9 (ACCEPTANCE.md), P0 — Kick: честный mergeStatements на записи --fake-llm. Kick карточки «AirPods Max»
// патчит программу строкой `airpods = null` (видна в ленте Switchboard), tile.remove — только ей; остальные плитки
// не уходят и не перевходят (тот же participant id, нет нового bot.joined). Патч модели («добавь Sennheiser») — P1, не здесь.
import { expect, test } from '@playwright/test';
import { act, ask, members, stand, streamEnd, ticker } from './stand.ts';

const live = stand();

test('AC-9: Kick карточки — `= null` в программе, tile.remove только ей, остальные с тем же id', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  await ask(robot, ['Litescrape', 'Simple Free Tools']);
  await act(robot, 'admit', 'Litescrape');
  await act(robot, 'admit', 'Simple Free Tools');
  await expect.poll(() => wire.some(streamEnd), { timeout: 30_000, message: 'стрим не закончился' }).toBe(true);
  await expect.poll(async () => {
    const names = (await members(robot)).map((m) => m.name);
    return names.some((n) => n.includes('AirPods')) && !names.some((n) => /^[🛒💬]/u.test(n));
  }, { timeout: 30_000, message: 'карточка не вошла или инструменты не ушли' }).toBe(true);
  await robot.waitForTimeout(1_000); // последние upsert с данными

  const from = wire.length;
  const stay = (await members(robot)).filter((m) => !m.name.includes('AirPods')).map((m) => m.id).sort();
  await act(robot, 'kick', 'AirPods Max');
  await expect.poll(() => wire.slice(from).some((m) => m.t === 'tile.remove'), { timeout: 10_000 }).toBe(true);
  await robot.waitForTimeout(2_000); // нет ли запоздалых remove и перевходов
  const after = wire.slice(from);

  expect(after.filter((m) => m.t === 'tile.kicked').map((m) => m.key)).toEqual(['airpods-max']);
  expect(after.filter((m) => m.t === 'tile.remove').map(({ key, reason }) => ({ key, reason })))
    .toEqual([{ key: 'airpods-max', reason: 'kicked' }]);
  expect(after.flatMap((m) => ticker(m) ?? []), 'патч mergeStatements в ленте').toContain('airpods = null');
  expect(after.filter((m) => m.t === 'bot.joined'), 'никто не перевходит').toEqual([]);
  expect((await members(robot)).map((m) => m.id).sort()).toEqual(stay);
});
