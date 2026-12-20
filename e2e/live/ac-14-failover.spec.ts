// AC-14 (ACCEPTANCE.md): failover and actual cost on --fake-monid recordings (plan-0). One server per
// describe: the failover cause is set by the --fake-monid scenario (src/modules/monid/fake.ts) and applies to the first run.
// blocked by cap: Admit the premium SerpApi ($0.015 > per-run cap $0.01) while the primary Litescrape waits in the lobby;
// empty/slow/timeout: the primary opinions tool "Simple Free Tools" (first run), then Apify (blocked by cap) and Litescrape.
import { expect, test, type Page } from '@playwright/test';
import { act, ask, knocking, members, stand, type Wire } from './stand.ts';

const SFT = 'Simple Free';
const toolLeft = (wire: Wire[], id: string) => wire.find((m) => m.t === 'tool.leave' && m.toolId === id);

/** Next alternative for the same need: tool.knock from brain and a knock in the human's lobby, ≤ 2 s after the leave. */
async function nextKnock(robot: Page, wire: Wire[], leave: Wire): Promise<Wire> {
  const alt = () => wire.find((m) => m.t === 'tool.knock' && m.capability === leave.capability && m.ts >= leave.ts);
  await expect.poll(async () => !!alt() && (await knocking(robot)).includes(alt()!.displayName),
    { timeout: 10_000, intervals: [50], message: 'alternative did not knock' }).toBe(true);
  const seen = Date.now() - leave.at;
  console.log('alternative:', alt()!.displayName, '| tool.knock after', alt()!.ts - leave.ts, 'ms, in lobby after', seen, 'ms');
  expect(alt()!.ts - leave.ts).toBeLessThanOrEqual(2_000);
  expect(seen, 'alternative knock in the lobby').toBeLessThanOrEqual(2_000);
  return alt()!;
}

/** Admit `tool` and wait for it to leave; the leave badge and the last tool.status show the actual price. */
async function admitUntilLeave(robot: Page, wire: Wire[], tool: Wire, badge: string, work?: () => Promise<void>) {
  await act(robot, 'admit', tool.displayName);
  await work?.();
  await expect.poll(() => !!toolLeft(wire, tool.toolId), { timeout: 20_000 }).toBe(true);
  const leave = { ...toolLeft(wire, tool.toolId)!, capability: tool.capability } as Wire;
  expect(leave.badge).toBe(badge);
  expect(wire.filter((m) => m.t === 'tool.status' && m.toolId === tool.toolId).at(-1)!.badge).toBe(badge);
  return leave;
}

/** The primary opinions tool leaves with `badge`; the alternative knocks within ≤ 2 s. */
async function primaryFails(robot: Page, wire: Wire[], badge: string, work?: () => Promise<void>) {
  await ask(robot, ['Litescrape', 'SerpApi', SFT]);
  const sft = wire.find((m) => m.t === 'tool.knock' && m.displayName.includes(SFT))!;
  const leave = await admitUntilLeave(robot, wire, sft, badge, work);
  return { sft, alt: await nextKnock(robot, wire, leave) };
}

/** "refunded" only when Monid reports zero cost. */
const refundedOnlyAtZero = (wire: Wire[]) => {
  for (const m of wire.filter((x) => x.t === 'tool.status' && /refunded/.test(x.badge ?? ''))) expect(m.costUsd, m.badge).toBe(0);
};

test.describe('blocked by cap', () => {
const live = stand();

test('AC-14: tool leaves with an actual-price badge, alternative knocks within ≤ 2 s', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  await ask(robot, ['Litescrape', 'SerpApi']);
  const serp = wire.find((m) => m.t === 'tool.knock' && m.displayName.includes('SerpApi'))!;
  await act(robot, 'admit', 'SerpApi');
  await expect.poll(() => wire.some((m) => m.t === 'tool.leave' && m.toolId === serp.toolId), { timeout: 15_000 }).toBe(true);
  const leave = wire.find((m) => m.t === 'tool.leave' && m.toolId === serp.toolId)!;

  // actual price: there was no run, so $0.00, with the reason in the badge
  expect(wire.filter((m) => m.t === 'tool.status' && m.toolId === serp.toolId).map((m) => [m.state, m.costUsd, m.badge]))
    .toEqual([['blocked', 0, '$0.00 · blocked by cap']]);
  expect(leave.badge).toBe('$0.00 · blocked by cap');

  await nextKnock(robot, wire, { ...leave, capability: serp.capability } as Wire);
  expect(await knocking(robot), 'primary Litescrape keeps waiting').toEqual(expect.arrayContaining([expect.stringContaining('Litescrape')]));
  refundedOnlyAtZero(wire);
});
});


test.describe('empty', () => {
const live = stand({ monid: '--fake-monid=empty' });

test('AC-14: empty response gives "$0.00 · empty", alternative knocks within ≤ 2 s, after Admit the host tile has data', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  const { alt } = await primaryFails(robot, wire, '$0.00 · empty');
  // the opinions host tile (plan-0: reddit_toggle "Reddit reviews") waits for data: an empty response does not bring it in
  const HOST = { key: 'reddit_toggle', name: 'Reddit reviews' };
  const hostIn = async () => (await members(robot)).some((m) => m.name === HOST.name);
  expect(await hostIn(), 'host tile without data').toBe(false);

  // Apify ($0.06) is over the per-run cap, then Litescrape with a recorded run
  expect(alt.displayName).toContain('Apify');
  const lite = await nextKnock(robot, wire, await admitUntilLeave(robot, wire, alt, '$0.00 · blocked by cap'));
  expect(lite.displayName).toContain('Litescrape');
  await admitUntilLeave(robot, wire, lite, '$0.0001 · done');
  const done = wire.find((m) => m.t === 'tool.status' && m.toolId === lite.toolId && m.state === 'done')!;
  await expect.poll(() => wire.some((m) => m.t === 'tile.upsert' && m.tile.key === HOST.key && m.at >= done.at), { timeout: 10_000 }).toBe(true);
  await expect.poll(hostIn, { timeout: 10_000, message: 'host tile did not come back with data' }).toBe(true);
  refundedOnlyAtZero(wire);
});
});

test.describe('slow', () => {
const live = stand({ monid: '--fake-monid=slow' });

test('AC-14: Kick of a running tool gives "$0.00 · kicked" (stop is not billed), alternative knocks', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  await primaryFails(robot, wire, '$0.00 · kicked', async () => {
    await expect.poll(async () => (await members(robot)).some((m) => m.name.includes(SFT)), { timeout: 10_000 }).toBe(true);
    await new Promise((r) => setTimeout(r, 2_000));
    const sft = wire.find((m) => m.t === 'tool.knock' && m.displayName.includes(SFT))!;
    expect(toolLeft(wire, sft.toolId), 'run still in progress').toBeUndefined();
    await act(robot, 'kick', SFT);
  });
  refundedOnlyAtZero(wire);
});
});

test.describe('timeout', () => {
const live = stand({ monid: '--fake-monid=timeout' });

test('AC-14: timeout gives "$0.00 · timed out", alternative knocks within ≤ 2 s', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  await primaryFails(robot, wire, '$0.00 · timed out');
  refundedOnlyAtZero(wire);
});
});
