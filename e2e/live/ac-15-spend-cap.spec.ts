// AC-15 (ACCEPTANCE.md), SPEC §5.4: session cap 0.002 on --fake-monid recordings. A run over the cap does not start
// ("blocked by cap $0.00"); Mute Switchboard → `$0-only`: only free tools knock. The global cap is a unit test (tests/monid/spend.test.ts).
import { expect, test } from '@playwright/test';
import { act, ask, knocking, stand, type Wire, whisper } from './stand.ts';

const live = stand({ env: { SESSION_CAP_USD: '0.002', PER_RUN_MAX_USD: '0.02' } }) // per-run above SerpApi ($0.015): the block comes from the session cap;
const board = (wire: Wire[]) => wire.filter((m) => m.t === 'tile.upsert' && m.tile.key === 'switchboard').map((m) => m.tile.props);

test('AC-15: run over the cap does not start; Mute Switchboard → $0-only, paid tools do not knock', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  await ask(robot, ['Litescrape', 'SerpApi']);
  const knocks = wire.filter((m) => m.t === 'tool.knock');
  console.log('knocks:', knocks.map((m) => [m.displayName, m.priceUsd]));

  // cap and mode on the Switchboard
  await expect.poll(() => board(wire).length, { timeout: 15_000 }).toBeGreaterThan(0);
  expect(board(wire).at(-1)).toMatchObject({ mode: 'paid', capUsd: 0.002, spentUsd: 0 });

  // paid (> cap): the run does not start
  const paid = knocks.find((m) => m.priceUsd > 0.002)!;
  expect(paid, 'plan-0 has a paid tool above the cap').toBeTruthy();
  await act(robot, 'admit', 'SerpApi');
  await expect.poll(() => wire.some((m) => m.t === 'tool.leave' && m.toolId === paid.toolId), { timeout: 15_000 }).toBe(true);
  expect(wire.filter((m) => m.t === 'tool.status' && m.toolId === paid.toolId).map((m) => [m.state, m.costUsd, m.badge]))
    .toEqual([['blocked', 0, '$0.00 · blocked by cap']]);

  // Mute Switchboard → $0-only: only free tools knock
  const from = wire.length;
  await act(robot, 'mute', 'Switchboard');
  await expect.poll(() => wire.slice(from).some((m) => m.t === 'tile.muted' && m.key === 'switchboard'), { timeout: 10_000 }).toBe(true);
  await robot.waitForTimeout(3_000);
  // EveryInfra ($0.0014) fits the cap, but in $0-only a paid run does not start
  await expect.poll(async () => (await knocking(robot)).some((n) => n.includes('EveryInfra')), { timeout: 15_000 }).toBe(true);
  const every = wire.find((m) => m.t === 'tool.knock' && m.displayName.includes('EveryInfra'))!;
  await act(robot, 'admit', 'EveryInfra');
  await expect.poll(() => wire.some((m) => m.t === 'tool.leave' && m.toolId === every.toolId), { timeout: 15_000 }).toBe(true);
  expect(wire.filter((m) => m.t === 'tool.status' && m.toolId === every.toolId).map((m) => [m.state, m.costUsd, m.badge]))
    .toEqual([['blocked', 0, '$0.00 · blocked by cap']]);
  // after Mute no new paid tools knock in the lobby
  const late = wire.slice(from).filter((m) => m.t === 'tool.knock' && m.priceUsd > 0);
  console.log('paid knocks after Mute:', late.map((m) => m.displayName));
  expect(late, 'paid tools do not knock in $0-only').toEqual([]);

  // unmute: private "on" to the Switchboard (ADR-0008) → tile.muted false → mode is paid again
  const from2 = wire.length;
  await whisper(robot, 'Switchboard', 'on');
  await expect.poll(() => wire.slice(from2).some((m) => m.t === 'tile.muted' && m.key === 'switchboard' && !m.muted), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => board(wire).at(-1)?.mode, { timeout: 5_000 }).toBe('paid');
});
