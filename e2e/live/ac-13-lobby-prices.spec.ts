// AC-13 (ACCEPTANCE.md): лобби с ценами из записей --fake-monid (plan-0: prices + opinions reddit/youtube).
// Deny — Search1API, Admit — Litescrape и Simple Free Tools. SerpApi ($0.015 > per-run cap $0.01) остаётся в лобби:
// его Admit — это blocked by cap и failover (AC-14). maxCost у run в журнале WS не виден — его проверяет unit.
/* eslint-disable @typescript-eslint/no-explicit-any -- записи Monid читаются как есть */
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { act, ask, knocking, stand } from './stand.ts';

const live = stand();
/** Цена кандидата в записи Monid (fake inspect отдаёт inspect-*.json, если он записан, иначе элемент discover). */
const price = (file: string, provider: string, endpoint: string): number => {
  const j = JSON.parse(readFileSync(`fixtures/monid/${file}`, 'utf8'));
  const c = (j.results ?? [j]).find((r: any) => r.provider === provider && r.endpoint === endpoint);
  return (c.price.default ?? c.price).amount.value; // TIERED — по default (PER_CALL)
};
const PRICES: Record<string, number> = {
  '🛒 Litescrape': price('discover-product-prices-comparison.json', 'litescrape', '/google/shopping'),
  '🛒 SerpApi': price('discover-product-prices-comparison.json', 'serpapi', '/google/shopping'),
  '💬 Simple Free Tools': price('inspect-sft-reddit-comments.json', 'sft', '/free/reddit/comments'),
  '💬 Search1API': price('discover-web-search.json', 'search1api', '/search'),
};

test('AC-13: цена в имени стука из записи inspect; Deny — без run, «$0.00 · denied»; Admit — run, Tool-бот входит', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser);
  await ask(robot, ['Litescrape', 'SerpApi', 'Simple Free Tools', 'Search1API']);

  // имя стука = displayName tool.knock, в нём цена из записи, priceUsd совпадает с записью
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
    { timeout: 30_000, message: 'инструменты не ушли' }).toBe(true);
  await robot.waitForTimeout(2_000); // нет ли запоздалого run, стука альтернативы, входа бота

  // Deny человека: без run, бейдж «$0.00 · denied», бот в комнату не входит, альтернатива не стучится
  expect(of('Search1API', 'lobby.denied').map((m) => !!m.by), 'Deny человека, а не сбой входа').toEqual([true]);
  expect(of('Search1API', 'tool.status').map((m) => [m.state, m.costUsd, m.badge])).toEqual([['denied', 0, '$0.00 · denied']]);
  expect(of('Search1API', 'tool.leave').map((m) => m.badge)).toEqual(['$0.00 · denied']);
  expect(of('Search1API', 'bot.joined')).toEqual([]);
  expect(wire.filter((m) => m.t === 'tool.knock'), 'новых стуков нет').toHaveLength(knocks.length);

  // Admit: run (running → done), Tool-бот входит в комнату
  for (const n of ['Litescrape', 'Simple Free Tools']) {
    const st = of(n, 'tool.status').map((m) => m.state);
    expect(of(n, 'lobby.admitted'), n).toHaveLength(1);
    expect(of(n, 'bot.joined'), n).toHaveLength(1);
    expect([st[0], st.at(-1)], n).toEqual(['running', 'done']);
    expect(of(n, 'tool.leave').map((m) => m.badge), n).toEqual([expect.stringMatching(/^\$\d+\.\d+ · done$/)]);
  }
});
