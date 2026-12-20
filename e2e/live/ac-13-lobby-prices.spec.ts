// AC-13 (ACCEPTANCE.md): lobby with prices from --fake-monid recordings (plan-0: prices + opinions reddit/youtube).
// Deny Search1API, Admit Litescrape and Simple Free Tools. SerpApi ($0.015 > per-run cap $0.01) stays in the lobby:
// its Admit means blocked by cap and failover (AC-14). The run maxCost is not visible in the WS log; a unit test checks it.
/* eslint-disable @typescript-eslint/no-explicit-any -- Monid recordings are read as is */
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { act, ask, knocking, stand } from './stand.ts';

const live = stand();
/** Candidate price in the Monid recording (fake inspect returns inspect-*.json if recorded, otherwise the discover item). */
const price = (file: string, provider: string, endpoint: string): number => {
  const j = JSON.parse(readFileSync(`fixtures/monid/${file}`, 'utf8'));
  const c = (j.results ?? [j]).find((r: any) => r.provider === provider && r.endpoint === endpoint);
  return (c.price.default ?? c.price).amount.value; // TIERED: use default (PER_CALL)
};
const PRICES: Record<string, number> = {
  '🛒 Litescrape': price('discover-product-prices-comparison.json', 'litescrape', '/google/shopping'),
  '🛒 SerpApi': price('discover-product-prices-comparison.json', 'serpapi', '/google/shopping'),
  '💬 Simple Free Tools': price('inspect-sft-reddit-comments.json', 'sft', '/free/reddit/comments'),
  '💬 Search1API': price('discover-web-search.json', 'search1api', '/search'),
};

test('AC-13: knock name carries the price from the inspect recording; Deny: no run, "$0.00 · denied"; Admit: run, Tool bot joins', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  await ask(robot, ['Litescrape', 'SerpApi', 'Simple Free Tools', 'Search1API']);

  // knock name = tool.knock displayName, with the price from the recording; priceUsd matches the recording
  const knocks = wire.filter((m) => m.t === 'tool.knock');
  expect((await knocking(robot)).sort()).toEqual(knocks.map((k) => k.displayName).sort());
  for (const [name, usd] of Object.entries(PRICES)) {
    const k = knocks.find((m) => m.displayName.startsWith(`${name} · `));
    expect(k?.displayName, name).toContain(` · $${usd.toFixed(4)}`);
    expect(k?.priceUsd, name).toBe(usd);
  }

  const id = (n: string) => knocks.find((m) => m.displayName.includes(n))!.toolId as string;
  const of = (n: string, t: string) => wire.filter((m) => m.t === t && m.toolId === id(n));
  await act(robot, 'deny', 'Search1API');
  await act(robot, 'admit', 'Litescrape');
  await act(robot, 'admit', 'Simple Free Tools');
  await expect.poll(() => ['Search1API', 'Litescrape', 'Simple Free Tools'].every((n) => of(n, 'tool.leave').length),
    { timeout: 30_000, message: 'tools did not leave' }).toBe(true);
  await robot.waitForTimeout(2_000); // check for a late run, an alternative knock, a bot joining

  // human Deny: no run, badge "$0.00 · denied", bot does not join the room, no alternative knocks
  expect(of('Search1API', 'lobby.denied').map((m) => !!m.by), 'human Deny, not a join failure').toEqual([true]);
  expect(of('Search1API', 'tool.status').map((m) => [m.state, m.costUsd, m.badge])).toEqual([['denied', 0, '$0.00 · denied']]);
  expect(of('Search1API', 'tool.leave').map((m) => m.badge)).toEqual(['$0.00 · denied']);
  expect(of('Search1API', 'bot.joined')).toEqual([]);
  expect(wire.filter((m) => m.t === 'tool.knock'), 'no new knocks').toHaveLength(knocks.length);

  // Admit: run (running → done), Tool bot joins the room
  for (const n of ['Litescrape', 'Simple Free Tools']) {
    const st = of(n, 'tool.status').map((m) => m.state);
    expect(of(n, 'lobby.admitted'), n).toHaveLength(1);
    expect(of(n, 'bot.joined'), n).toHaveLength(1);
    expect([st[0], st.at(-1)], n).toEqual(['running', 'done']);
    expect(of(n, 'tool.leave').map((m) => m.badge), n).toEqual([expect.stringMatching(/^\$\d+\.\d+ · done$/)]);
  }
});
