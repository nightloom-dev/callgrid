// AC-5 (ACCEPTANCE.md), P0 — «Судья сам за ≤ 15 с», локальная часть: чистый браузер → `/` лаунчера → «Start my call» →
// человек в комнате ≤ 15 с (без prejoin), оператор на месте, Admit/Mute/Kick работают. «На VM» и телефон — вручную.
// Движок в лаунчере живёт в Chromium сервера, его WS отсюда не виден: «человек в комнате» — APP.conference.isJoined()
// на странице Jitsi (по этому событию движок и шлёт human.joined); состав комнаты и действия — robot-модератор.
import { expect, test } from '@playwright/test';
import { act, ask, inRoom, launcherStand, members } from './stand.ts';

const live = launcherStand();

test('AC-5: клик «Start my call» → в комнате ≤ 15 с без prejoin; оператор, Admit, Mute, Kick', async ({ browser }) => {
  test.setTimeout(120_000);
  const { page, t0, url } = await live.click();
  await expect.poll(() => inRoom(page), { timeout: 15_000, intervals: [100], message: 'человек не в комнате за 15 с' }).toBe(true);
  const took = Date.now() - t0;
  console.log('клик → в комнате:', took, 'мс');
  expect(took).toBeLessThanOrEqual(15_000);
  await expect(page.getByTestId('prejoin.joinMeeting'), 'экрана prejoin нет').toHaveCount(0);

  const robot = await live.robot(browser, await url);
  await expect.poll(async () => (await members(robot)).some((m) => m.name.includes('Switchboard')),
    { timeout: 15_000, message: 'оператора нет в комнате' }).toBe(true);

  // Admit обоих стуков → стрим программы → плитки; Mute и Kick одной плитки
  await ask(robot, ['Litescrape', 'Simple Free Tools']);
  await act(robot, 'admit', 'Litescrape');
  await act(robot, 'admit', 'Simple Free Tools');
  await expect.poll(async () => (await members(robot)).some((m) => m.name.includes('AirPods')), { timeout: 40_000, message: 'плитки не вошли после Admit' }).toBe(true);
  await robot.waitForTimeout(2_000);
  await act(robot, 'mute', 'AirPods Max'); // бросает, если плитки нет
  await act(robot, 'kick', 'AirPods Max');
  await expect.poll(async () => (await members(robot)).some((m) => m.name.includes('AirPods Max')), { timeout: 10_000 }).toBe(false);
  expect((await members(robot)).some((m) => m.name.includes('Switchboard')), 'оператор остался').toBe(true);
});
