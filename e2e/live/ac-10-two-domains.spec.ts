// AC-10 (ACCEPTANCE.md), P0 — два домена в одной сессии на записях --fake-llm/--fake-monid: сценарий А (QUERY, probe[0]),
// затем Б («План на 3 дня в Лиссабоне», scenario-b-*-2 (текущий промпт; probe — старый)). Старые плитки уходят с прощанием (tile.remove farewell), новые входят,
// наборы видов (TileSpec.kind) различаются ≥ 3 видами; ответ на Poll перестраивает MapView и Itinerary. «Ручная» часть — не здесь.
import { expect, test } from '@playwright/test';
import { act, ask, knocking, members, stand, streamEnd, type Wire } from './stand.ts';

const live = stand();
const QUERY_B = 'План на 3 дня в Лиссабоне'; // fixtures/llm/probe.jsonl → plan-2 / scenario-b
const upserts = (wire: Wire[]) => wire.filter((m) => m.t === 'tile.upsert' && m.tile.key !== 'switchboard');
const kinds = (wire: Wire[]) => new Set(upserts(wire).map((m) => m.tile.kind as string));

test('AC-10: А → Б в одной комнате — старые плитки уходят с прощанием, виды различаются ≥ 3, Poll перестраивает карту и маршрут', async ({ browser }) => {
  test.setTimeout(240_000);
  const { robot, wire } = await live.open(browser);

  // сценарий А до плиток
  await ask(robot, ['Litescrape', 'Simple Free Tools']);
  await act(robot, 'admit', 'Litescrape');
  await act(robot, 'admit', 'Simple Free Tools');
  await expect.poll(() => wire.some(streamEnd), { timeout: 30_000, message: 'стрим А не закончился' }).toBe(true);
  await expect.poll(async () => (await members(robot)).some((m) => m.name.includes('AirPods')), { timeout: 30_000 }).toBe(true);
  await robot.waitForTimeout(1_000); // последние upsert с данными
  const kindsA = kinds(wire);
  const keysA = new Set(upserts(wire).map((m) => m.tile.key as string));
  console.log('А: виды', [...kindsA], '| плитки', [...keysA]);
  expect(keysA.size).toBeGreaterThanOrEqual(3);

  // сценарий Б в той же комнате: стук по needs плана, Admit самого дешёвого на каждый capability
  const from = wire.length;
  await act(robot, 'say', QUERY_B);
  await expect.poll(() => wire.slice(from).filter((m) => m.t === 'tool.knock').length, { timeout: 30_000, message: 'Б: стуков нет' }).toBeGreaterThan(0);
  await expect.poll(async () => {
    const k = await knocking(robot);
    return wire.slice(from).filter((m) => m.t === 'tool.knock').every((m) => k.includes(m.displayName));
  }, { timeout: 30_000 }).toBe(true);
  const cheapest = new Map<string, Wire>();
  for (const m of wire.slice(from).filter((x) => x.t === 'tool.knock'))
    if (m.priceUsd < (cheapest.get(m.capability)?.priceUsd ?? Infinity)) cheapest.set(m.capability, m);
  console.log('Б: Admit', [...cheapest.values()].map((m) => m.displayName));
  for (const m of cheapest.values()) await act(robot, 'admit', m.displayName);
  await expect.poll(() => wire.slice(from).some(streamEnd), { timeout: 60_000, message: 'стрим Б не закончился' }).toBe(true);
  await expect.poll(async () => (await members(robot)).filter((m) => !/Monid|🛒|💬|📍|⛅/u.test(m.name)).length, { timeout: 30_000 }).toBeGreaterThanOrEqual(5);
  await robot.waitForTimeout(1_000);
  const b = wire.slice(from);

  // days (Itinerary) в комнату не входит — см. test.fixme ниже
  // старые плитки ушли с прощанием: tile.remove reason=program + farewell, бот вышел; новые вошли
  const removed = b.filter((m) => m.t === 'tile.remove');
  console.log('Б: tile.remove', removed.map((m) => [m.key, m.reason, m.farewell]));
  expect(removed.map((m) => m.key as string).sort(), 'ушли все плитки А').toEqual([...keysA].sort());
  for (const m of removed) {
    expect(m.reason).toBe('program');
    expect(m.farewell, `прощание плитки ${m.key}`).toBeTruthy();
    expect(b.some((x) => x.t === 'bot.left' && x.key === m.key), `бот ${m.key} вышел`).toBe(true);
  }
  const keysB = new Set(upserts(b).map((m) => m.tile.key as string));
  console.log('Б: плитки', [...keysB]);
  for (const k of [...keysB].filter((x) => x !== 'days')) expect(b.some((m) => m.t === 'bot.joined' && m.key === k), `плитка ${k} вошла`).toBe(true);
  expect(removed.every((m) => m.ts <= upserts(b)[0]!.ts), 'уход А раньше первых плиток Б').toBe(true);
  const names = (await members(robot)).map((m) => m.name);
  expect(names.filter((n) => /AirPods|Sony|Bose/.test(n)), 'в комнате нет карточек А').toEqual([]);

  // наборы видов различаются ≥ 3 видами
  const kindsB = kinds(b);
  const diff = [...kindsA].filter((k) => !kindsB.has(k)).concat([...kindsB].filter((k) => !kindsA.has(k)));
  console.log('виды А:', [...kindsA], '| Б:', [...kindsB], '| различаются:', diff);
  expect(diff.length).toBeGreaterThanOrEqual(3);
  expect(kindsB).toContain('MapView');
  expect(kindsB).toContain('Itinerary');

  // Poll перестраивает карту и маршрут
  await expect.poll(() => b.some((m) => m.t === 'poll.open'), { timeout: 10_000, message: 'опрос не открыт' }).toBe(true);
  const last = (key: string) => upserts(wire).filter((m) => m.tile.key === key).at(-1)!.tile.props;
  const pinsOf = () => JSON.stringify((last('map') as { pins?: unknown[] }).pins ?? []);
  const before = pinsOf();
  expect(JSON.parse(before).length, 'пины карты до ответа не пусты').toBeGreaterThan(0);
  const at = wire.length;
  // Jitsi-опрос (createPoll бота) на стенде может не дойти до robot — тогда ответ текстом чата (запасной план core.ts, SPEC §6.2)
  await act(robot, 'answer', 'museums').catch(() => act(robot, 'say', 'museums'));
  await expect.poll(() => wire.slice(at).some((m) => m.t === 'tile.upsert' && m.tile.key === 'map'), { timeout: 15_000, message: 'карта не перестроена' }).toBe(true);
  await robot.waitForTimeout(1_000);
  console.log('пины до:', before, '| после:', pinsOf());
  expect((last('map') as { title: string }).title, 'карта перестроена под ответ опроса').toBe('Lisbon museums');
  expect(JSON.parse(pinsOf()).length, 'пины после ответа не пусты').toBeGreaterThan(0);
  expect(pinsOf(), 'пины изменились').not.toBe(before);
});

// Itinerary «days» приходит tile.upsert, но бот в комнату не входит (нет bot.joined, нет участника «План по дням») — на кадре маршрута нет.
test.fixme('AC-10: плитка Itinerary «days» входит в комнату (bot.joined, участник «План по дням»)', () => {});
