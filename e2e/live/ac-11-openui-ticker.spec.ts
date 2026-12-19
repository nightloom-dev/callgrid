// AC-11 (ACCEPTANCE.md, SPEC K7) — видимый OpenUI Lang: в props Switchboard `ticker` — последние строки программы,
// ≥ 2 обновлений в секунду, пока идёт стрим (--fake-llm, чанки по ~55 мс); после Kick карточки — строка патча.
// «Моноширинный ≥ 24 px на кадре» страница движка не показывает (canvas; шрифт задаёт tiles/switchboard.ts: MONO,
// MIN_PX) — остаётся ручной проверке по кадру. Hoisting и partial — в ac-7, патч Kick/tile.remove — в ac-9.
import { expect, test } from '@playwright/test';
import { act, ask, members, stand, streamEnd, ticker } from './stand.ts';

const live = stand();

test('AC-11: лента программы обновляется ≥ 2 раз/с во время стрима; после Kick — строка патча', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  await ask(robot, ['Litescrape', 'Simple Free Tools']);
  await act(robot, 'admit', 'Litescrape');
  await act(robot, 'admit', 'Simple Free Tools');
  await expect.poll(() => wire.some(streamEnd), { timeout: 30_000, message: 'стрим не закончился' }).toBe(true);

  // обновления ленты: upsert Switchboard, у которого ticker непуст и отличается от предыдущего
  const end = wire.find(streamEnd)!;
  const ups = wire.filter((m) => ticker(m)?.length && m.at <= end.at);
  const changes = ups.filter((m, i) => i === 0 || JSON.stringify(ticker(m)) !== JSON.stringify(ticker(ups[i - 1]!)));
  const secs = (end.at - changes[0]!.at) / 1000;
  const rate = (changes.length - 1) / secs;
  console.log(`лента: ${changes.length} обновлений за ${secs.toFixed(2)} с = ${rate.toFixed(1)}/с`);
  expect(secs, 'стрим длится заметное время').toBeGreaterThan(1);
  expect(rate, 'обновлений ленты в секунду').toBeGreaterThanOrEqual(2);
  for (const m of changes) expect(ticker(m)!.length, 'в ленте последние строки, не вся программа').toBeLessThanOrEqual(3);

  // после Kick — строка патча
  await expect.poll(async () => {
    const names = (await members(robot)).map((m) => m.name);
    return names.some((n) => n.includes('AirPods')) && !names.some((n) => /^[🛒💬]/u.test(n));
  }, { timeout: 30_000, message: 'карточка не вошла или инструменты не ушли' }).toBe(true);
  await robot.waitForTimeout(1_000);
  const from = wire.length;
  await act(robot, 'kick', 'AirPods Max');
  await expect.poll(() => wire.slice(from).flatMap((m) => ticker(m) ?? []).some((l) => /^airpods = null$/.test(l)),
    { timeout: 10_000, message: 'нет строки патча в ленте' }).toBe(true);
});
