// AC-14 (ACCEPTANCE.md): failover и фактическая стоимость на записях --fake-monid (plan-0). Один сервер — один
// describe: повод для failover задаёт сценарий --fake-monid (src/modules/monid/fake.ts), он действует на первый run.
// blocked by cap — Admit премиального SerpApi ($0.015 > per-run cap $0.01), пока первичный Litescrape ждёт в лобби;
// empty/slow/timeout — первичный opinions «Simple Free Tools» (первый run), дальше Apify (blocked by cap) и Litescrape.
import { expect, test, type Page } from '@playwright/test';
import { act, ask, knocking, members, stand, type Wire } from './stand.ts';

const SFT = 'Simple Free';
const toolLeft = (wire: Wire[], id: string) => wire.find((m) => m.t === 'tool.leave' && m.toolId === id);

/** Следующая альтернатива того же need: tool.knock от brain и стук в лобби у человека — ≤ 2 с после ухода. */
async function nextKnock(robot: Page, wire: Wire[], leave: Wire): Promise<Wire> {
  const alt = () => wire.find((m) => m.t === 'tool.knock' && m.capability === leave.capability && m.ts >= leave.ts);
  await expect.poll(async () => !!alt() && (await knocking(robot)).includes(alt()!.displayName),
    { timeout: 10_000, intervals: [50], message: 'альтернатива не постучалась' }).toBe(true);
  const seen = Date.now() - leave.at;
  console.log('альтернатива:', alt()!.displayName, '| tool.knock через', alt()!.ts - leave.ts, 'мс, в лобби через', seen, 'мс');
  expect(alt()!.ts - leave.ts).toBeLessThanOrEqual(2_000);
  expect(seen, 'стук альтернативы в лобби').toBeLessThanOrEqual(2_000);
  return alt()!;
}

/** Admit `tool`, ждёт его ухода; бейдж ухода и последнего tool.status — фактическая цена. */
async function admitUntilLeave(robot: Page, wire: Wire[], tool: Wire, badge: string, work?: () => Promise<void>) {
  await act(robot, 'admit', tool.displayName);
  await work?.();
  await expect.poll(() => !!toolLeft(wire, tool.toolId), { timeout: 20_000 }).toBe(true);
  const leave = { ...toolLeft(wire, tool.toolId)!, capability: tool.capability } as Wire;
  expect(leave.badge).toBe(badge);
  expect(wire.filter((m) => m.t === 'tool.status' && m.toolId === tool.toolId).at(-1)!.badge).toBe(badge);
  return leave;
}

/** Первичный opinions уходит с `badge`, альтернатива стучится ≤ 2 с. */
async function primaryFails(robot: Page, wire: Wire[], badge: string, work?: () => Promise<void>) {
  await ask(robot, ['Litescrape', 'SerpApi', SFT]);
  const sft = wire.find((m) => m.t === 'tool.knock' && m.displayName.includes(SFT))!;
  const leave = await admitUntilLeave(robot, wire, sft, badge, work);
  return { sft, alt: await nextKnock(robot, wire, leave) };
}

/** «refunded» — только при нулевой стоимости от Monid. */
const refundedOnlyAtZero = (wire: Wire[]) => {
  for (const m of wire.filter((x) => x.t === 'tool.status' && /refunded/.test(x.badge ?? ''))) expect(m.costUsd, m.badge).toBe(0);
};

test.describe('blocked by cap', () => {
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

  await nextKnock(robot, wire, { ...leave, capability: serp.capability } as Wire);
  expect(await knocking(robot), 'первичный Litescrape ждёт дальше').toEqual(expect.arrayContaining([expect.stringContaining('Litescrape')]));
  refundedOnlyAtZero(wire);
});
});


test.describe('empty', () => {
const live = stand({ monid: '--fake-monid=empty' });

test('AC-14: пустой ответ — «$0.00 · empty», альтернатива стучится ≤ 2 с, после Admit хост-плитка с данными', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  const { alt } = await primaryFails(robot, wire, '$0.00 · empty');
  // хост-плитка opinions (plan-0: reddit_toggle «Отзывы Reddit») ждёт данных: пустой ответ её не выводит
  const HOST = { key: 'reddit_toggle', name: 'Отзывы Reddit' };
  const hostIn = async () => (await members(robot)).some((m) => m.name === HOST.name);
  expect(await hostIn(), 'хост-плитка без данных').toBe(false);

  // Apify ($0.06) — сверх per-run cap, дальше Litescrape с записью run
  expect(alt.displayName).toContain('Apify');
  const lite = await nextKnock(robot, wire, await admitUntilLeave(robot, wire, alt, '$0.00 · blocked by cap'));
  expect(lite.displayName).toContain('Litescrape');
  await admitUntilLeave(robot, wire, lite, '$0.0001 · done');
  const done = wire.find((m) => m.t === 'tool.status' && m.toolId === lite.toolId && m.state === 'done')!;
  await expect.poll(() => wire.some((m) => m.t === 'tile.upsert' && m.tile.key === HOST.key && m.at >= done.at), { timeout: 10_000 }).toBe(true);
  await expect.poll(hostIn, { timeout: 10_000, message: 'хост-плитка не вернулась с данными' }).toBe(true);
  refundedOnlyAtZero(wire);
});
});

test.describe('slow', () => {
const live = stand({ monid: '--fake-monid=slow' });

test('AC-14: Kick работающего инструмента — «$0.00 · kicked» (stop не тарифицируется), альтернатива стучится', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  await primaryFails(robot, wire, '$0.00 · kicked', async () => {
    await expect.poll(async () => (await members(robot)).some((m) => m.name.includes(SFT)), { timeout: 10_000 }).toBe(true);
    await new Promise((r) => setTimeout(r, 2_000));
    const sft = wire.find((m) => m.t === 'tool.knock' && m.displayName.includes(SFT))!;
    expect(toolLeft(wire, sft.toolId), 'run ещё идёт').toBeUndefined();
    await act(robot, 'kick', SFT);
  });
  refundedOnlyAtZero(wire);
});
});

test.describe('timeout', () => {
const live = stand({ monid: '--fake-monid=timeout' });

test('AC-14: таймаут — «$0.00 · timed out», альтернатива стучится ≤ 2 с', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  await primaryFails(robot, wire, '$0.00 · timed out');
  refundedOnlyAtZero(wire);
});
});
