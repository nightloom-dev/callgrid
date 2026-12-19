// AC-1 (ACCEPTANCE.md): сквозной путь на записях в локальном Jitsi. Стенд и что нужно для запуска — stand.ts.
// Человек — robot-модератор (robot.html): пишет запрос в чат, делает Admit, Mute, Kick.
import { expect, test } from '@playwright/test';
import { act, frames, knocking, members, QUERY, stand } from './stand.ts';

const live = stand();

test('AC-1: стук с ценой, Admit, ≥ 3 плитки по ходу, Mute, Kick', async ({ browser }) => {
  test.setTimeout(120_000);
  const { engine, robot } = await live.open(browser);
  expect((await members(robot)).map((m) => m.name).join(', ')).toContain('Switchboard');
  const before = new Set((await members(robot)).map((m) => m.id));

  await act(robot, 'say', QUERY);
  await expect.poll(async () => (await knocking(robot)).join(' | '), { timeout: 30_000 }).toMatch(/\$\d/);
  const knock = (await knocking(robot)).find((n) => /\$\d/.test(n))!;
  console.log('стук:', knock, '| все:', await knocking(robot));

  // Admit; плитки входят по мере statement'ов — каждую новую фиксируем с моментом появления
  const name = knock.split(' · ')[0]!;
  await act(robot, 'admit', name);
  const opinions = (await knocking(robot)).find((n) => n.startsWith('💬'))!.split(' · ')[0]!; // мнения — чтобы Mute было что пересчитать
  await act(robot, 'admit', opinions);
  const seen = new Map<string, { name: string; at: number }>();
  const t0 = Date.now();
  while (Date.now() - t0 < 40_000) {
    for (const m of await members(robot)) if (!before.has(m.id) && !seen.has(m.id)) seen.set(m.id, { name: m.name, at: Date.now() - t0 });
    if (seen.size >= 3 && Date.now() - Math.max(...[...seen.values()].map((s) => s.at)) - t0 > 5_000) break;
    await robot.waitForTimeout(100);
  }
  console.log('вошли:', [...seen.values()]);
  const tiles = [...seen.values()].filter((s) => !s.name.includes(name) && !s.name.includes(opinions));
  expect(tiles.length).toBeGreaterThanOrEqual(3);
  expect(new Set(tiles.map((s) => s.at)).size, 'плитки вошли не разом').toBeGreaterThan(1);

  // Mute FilterToggle: инструменты ушли, кадр баров устоялся — после Mute бары перерисованы без LLM
  await expect.poll(async () => (await members(robot)).filter((m) => /^[🛒💬]/u.test(m.name)).length, { timeout: 30_000 }).toBe(0);
  await robot.waitForTimeout(2_000);
  const bars = (await frames(engine)).bars;
  expect(bars, 'кадр BarChart').toBeTruthy();
  const calls = live.llmCalls();
  expect(calls, 'LLM вызывалась до Mute').toBeGreaterThan(0);
  await act(robot, 'mute', 'Reddit'); // FilterToggle «Отзывы Reddit» (plan-0); 💬-инструменты уже ушли
  await expect.poll(async () => (await frames(engine)).bars !== bars, { timeout: 10_000, message: 'Mute не пересчитал бары' }).toBe(true);
  await robot.waitForTimeout(1_000);
  expect(live.llmCalls(), 'Mute пересчитал без вызова LLM').toBe(calls);

  // Kick карточки: уходит только она
  const stay = (await members(robot)).filter((m) => !m.name.includes('AirPods')).map((m) => m.id);
  await act(robot, 'kick', 'AirPods Max');
  await expect.poll(async () => (await members(robot)).some((m) => m.name.includes('AirPods')), { timeout: 10_000 }).toBe(false);
  await robot.waitForTimeout(2_000);
  expect((await members(robot)).map((m) => m.id).sort()).toEqual(stay.sort());
});
