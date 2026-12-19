// AC-14 (ACCEPTANCE.md): failover и фактическая стоимость на записях --fake-monid (plan-0).
// Записи покрывают один повод для failover: Admit премиального SerpApi ($0.015 > per-run cap $0.01) — blocked by cap,
// пока первичный Litescrape ещё ждёт в лобби, и need не закрыт. Остальные шаги AC-14 записи не покрывают — fixme ниже.
import { expect, test } from '@playwright/test';
import { act, ask, knocking, stand } from './stand.ts';

const live = stand();

test('AC-14: инструмент уходит с бейджем фактической цены, альтернатива стучится ≤ 2 с', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  await ask(robot, ['Litescrape', 'SerpApi']);
  const serp = wire.find((m) => m.t === 'tool.knock' && m.displayName.includes('SerpApi'))!;
  await act(robot, 'admit', 'SerpApi');
  await expect.poll(() => wire.some((m) => m.t === 'tool.leave' && m.toolId === serp.toolId), { timeout: 15_000 }).toBe(true);
  const leave = wire.find((m) => m.t === 'tool.leave' && m.toolId === serp.toolId)!;

  // фактическая цена: run не было — $0.00, причина в бейдже
  expect(wire.filter((m) => m.t === 'tool.status' && m.toolId === serp.toolId).map((m) => [m.state, m.costUsd, m.badge]))
    .toEqual([['blocked', 0, '$0.00 · blocked by cap']]);
  expect(leave.badge).toBe('$0.00 · blocked by cap');

  // следующая альтернатива того же need: tool.knock от brain и стук в лобби у человека — ≤ 2 с после ухода
  const alt = () => wire.find((m) => m.t === 'tool.knock' && m.capability === serp.capability && m.ts >= leave.ts);
  await expect.poll(async () => !!alt() && (await knocking(robot)).includes(alt()!.displayName),
    { timeout: 10_000, intervals: [50], message: 'альтернатива не постучалась' }).toBe(true);
  const seen = Date.now() - leave.at;
  console.log('альтернатива:', alt()!.displayName, '| tool.knock через', alt()!.ts - leave.ts, 'мс, в лобби через', seen, 'мс');
  expect(alt()!.ts - leave.ts).toBeLessThanOrEqual(2_000);
  expect(seen, 'стук альтернативы в лобби').toBeLessThanOrEqual(2_000);
  expect(await knocking(robot), 'первичный Litescrape ждёт дальше').toEqual(expect.arrayContaining([expect.stringContaining('Litescrape')]));

  // «refunded» — только при нулевой стоимости от Monid
  for (const m of wire.filter((x) => x.t === 'tool.status' && /refunded/.test(x.badge ?? ''))) expect(m.costUsd, m.badge).toBe(0);
});

// Записи fixtures/monid не дают этих случаев на plan-0 — живая проверка ждёт записей или живого Monid.
test.fixme('AC-14: пустой ответ — «$0.00 · empty», альтернатива стучится ≤ 2 с', async () => {
  // fake run (src/modules/monid/fake.ts) берёт непустую запись раньше пустой: run-free-reddit-404 перекрыт
  // run-free-reddit-comments, а run-reddit-empty (scrapecreators) не попадает в отбор кандидатов plan-0.
});
test.fixme('AC-14: Kick работающего инструмента — «$0.0010 · kicked», альтернатива стучится', async () => {
  // fake run отвечает сразу (ms: 0): инструмент уходит раньше, чем его можно выгнать из комнаты.
});
test.fixme('AC-14: таймаут — бейдж «timed out», альтернатива стучится', async () => {
  // fake run не отдаёт state timeout.
});
test.fixme('AC-14: после Admit альтернативы хост-плитка возвращается с данными', async () => {
  // у альтернатив plan-0 нет записи run (EveryInfra /g2/compare, G2 и альтернативы opinions): fake run падает,
  // альтернатива уходит «failed», данных нет.
});
