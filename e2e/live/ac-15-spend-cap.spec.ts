// AC-15 (ACCEPTANCE.md), SPEC §5.4: session cap 0.002 на записях --fake-monid. Run сверх cap не стартует
// («blocked by cap $0.00»); Mute Switchboard → `$0-only`: стучатся только бесплатные. Глобальный cap — unit (tests/monid/spend.test.ts).
import { expect, test } from '@playwright/test';
import { act, ask, knocking, stand, type Wire, whisper } from './stand.ts';

const live = stand({ env: { SESSION_CAP_USD: '0.002', PER_RUN_MAX_USD: '0.02' } }) // per-run выше SerpApi ($0.015): блок — именно от cap сессии;
const board = (wire: Wire[]) => wire.filter((m) => m.t === 'tile.upsert' && m.tile.key === 'switchboard').map((m) => m.tile.props);

test('AC-15: run сверх cap не стартует; Mute Switchboard → $0-only, платные не стучатся', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  await ask(robot, ['Litescrape', 'SerpApi']);
  const knocks = wire.filter((m) => m.t === 'tool.knock');
  console.log('стуки:', knocks.map((m) => [m.displayName, m.priceUsd]));

  // потолок и режим на Switchboard
  await expect.poll(() => board(wire).length, { timeout: 15_000 }).toBeGreaterThan(0);
  expect(board(wire).at(-1)).toMatchObject({ mode: 'paid', capUsd: 0.002, spentUsd: 0 });

  // платный (> cap) — run не стартует
  const paid = knocks.find((m) => m.priceUsd > 0.002)!;
  expect(paid, 'в plan-0 есть платный инструмент дороже cap').toBeTruthy();
  await act(robot, 'admit', 'SerpApi');
  await expect.poll(() => wire.some((m) => m.t === 'tool.leave' && m.toolId === paid.toolId), { timeout: 15_000 }).toBe(true);
  expect(wire.filter((m) => m.t === 'tool.status' && m.toolId === paid.toolId).map((m) => [m.state, m.costUsd, m.badge]))
    .toEqual([['blocked', 0, '$0.00 · blocked by cap']]);

  // Mute Switchboard → $0-only: стучатся только бесплатные
  const from = wire.length;
  await act(robot, 'mute', 'Switchboard');
  await expect.poll(() => wire.slice(from).some((m) => m.t === 'tile.muted' && m.key === 'switchboard'), { timeout: 10_000 }).toBe(true);
  await robot.waitForTimeout(3_000);
  // EveryInfra ($0.0014) укладывается в cap, но в $0-only платный run не стартует
  await expect.poll(async () => (await knocking(robot)).some((n) => n.includes('EveryInfra')), { timeout: 15_000 }).toBe(true);
  const every = wire.find((m) => m.t === 'tool.knock' && m.displayName.includes('EveryInfra'))!;
  await act(robot, 'admit', 'EveryInfra');
  await expect.poll(() => wire.some((m) => m.t === 'tool.leave' && m.toolId === every.toolId), { timeout: 15_000 }).toBe(true);
  expect(wire.filter((m) => m.t === 'tool.status' && m.toolId === every.toolId).map((m) => [m.state, m.costUsd, m.badge]))
    .toEqual([['blocked', 0, '$0.00 · blocked by cap']]);
  // после Mute в лобби не стучатся новые платные
  const late = wire.slice(from).filter((m) => m.t === 'tool.knock' && m.priceUsd > 0);
  console.log('платные стуки после Mute:', late.map((m) => m.displayName));
  expect(late, 'платные не стучатся в $0-only').toEqual([]);

  // unmute: приватное «on» Switchboard (ADR-0008) → tile.muted false → режим снова paid
  const from2 = wire.length;
  await whisper(robot, 'Switchboard', 'on');
  await expect.poll(() => wire.slice(from2).some((m) => m.t === 'tile.muted' && m.key === 'switchboard' && !m.muted), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => board(wire).at(-1)?.mode, { timeout: 5_000 }).toBe('paid');
});
