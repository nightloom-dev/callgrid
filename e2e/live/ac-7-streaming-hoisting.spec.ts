// AC-7 (ACCEPTANCE.md, SPEC §5.7): стриминг и hoisting на записи --fake-llm (probe.jsonl, чанки по ~55 мс).
// По журналу WS движка: root — первая строка со ссылками вперёд; первая плитка раньше конца стрима; partial-плитки
// дописываются; плитки входят по одной. По кадрам движка: плитки появляются и перерисовываются по ходу стрима.
import { expect, test } from '@playwright/test';
import { act, ask, frames, stand, streamEnd, ticker, type Wire } from './stand.ts';

const live = stand();
const tile = (m: Wire) => m.t === 'tile.upsert' && m.tile.key !== 'switchboard';
/** Строки props по путям: { cons: ['Время работы от'] } → [['cons.0', 'Время работы от']]. */
const strings = (o: unknown, p = ''): [string, string][] => typeof o === 'string' ? [[p, o]]
  : o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => strings(v, p ? `${p}.${k}` : k)) : [];

test('AC-7: root первым со ссылками вперёд, плитки входят по ходу стрима, partial дописываются', async ({ browser }) => {
  test.setTimeout(120_000);
  const { engine, robot, wire } = await live.open(browser);
  await ask(robot, ['Litescrape', 'Simple Free Tools']);
  await act(robot, 'admit', 'Litescrape');
  await act(robot, 'admit', 'Simple Free Tools');

  // кадры движка, пока идёт стрим (session начинает его после первого Admit)
  const shots: { at: number; f: Record<string, string> }[] = [];
  for (const until = Date.now() + 30_000; !wire.some(streamEnd) && Date.now() < until;) {
    shots.push({ at: Date.now(), f: await frames(engine) });
    await engine.waitForTimeout(100);
  }
  const end = wire.find(streamEnd);
  expect(end, 'конец стрима (лента = последняя строка программы)').toBeTruthy();

  // hoisting: первая строка стрима — root; плитки, на которые он ссылается, объявлены позже
  const lines = wire.filter((m) => ticker(m)?.length);
  expect(ticker(lines[0]!)![0]).toMatch(/^root = /);
  const root = lines.flatMap((m) => ticker(m)!).find((l) => /^root = .*\]\)$/.test(l))!;
  const refs = /\[(.*)\]/.exec(root)![1]!.split(', ');
  expect(refs.length).toBeGreaterThanOrEqual(3);
  for (const r of refs) {
    const decl = lines.find((m) => ticker(m)!.some((l) => l.startsWith(`${r} = `)));
    expect(decl?.ts, `${r} объявлен после root`).toBeGreaterThan(lines[0]!.ts);
  }

  // первая плитка — раньше конца стрима, и не одна: до конца вошли ≥ 3 ключа
  const tiles = wire.filter(tile);
  const early = new Set(tiles.filter((m) => m.ts < end!.ts).map((m) => m.tile.key));
  console.log('upsert до конца стрима:', [...early], '| всего плиток:', new Set(tiles.map((m) => m.tile.key)).size);
  expect(tiles[0]!.ts).toBeLessThan(end!.ts);
  expect(early.size).toBeGreaterThanOrEqual(3);

  // partial: плитка приходит partial и потом становится полной; строка partial-плитки дописывается (префикс → длиннее)
  expect(tiles.some((m, i) => m.tile.partial && tiles.slice(i + 1).some((n) => n.tile.key === m.tile.key && !n.tile.partial))).toBe(true);
  const grown = tiles.flatMap((m, i) => !m.tile.partial ? [] : strings(m.tile.props).flatMap(([p, s]) =>
    tiles.slice(i + 1).filter((n) => n.tile.key === m.tile.key).flatMap((n) => strings(n.tile.props))
      .filter(([q, x]) => q === p && x.length > s.length && x.startsWith(s)).map(([, x]) => `${m.tile.key}.${p}: «${s}» → «${x}»`)));
  console.log('дописаны:', [...new Set(grown)]);
  expect(grown.length, 'строка partial-плитки дописывается').toBeGreaterThan(0);

  // плитки входят по одной: ≥ 3 bot.joined до конца стрима, разнесены во времени
  const joins = wire.filter((m) => m.t === 'bot.joined' && m.key && m.key !== 'switchboard' && m.at < end!.at).map((m) => m.at);
  console.log('bot.joined до конца стрима, мс от первого:', joins.map((a) => a - joins[0]!));
  expect(joins.length).toBeGreaterThanOrEqual(3);
  expect(joins.at(-1)! - joins[0]!, 'не пачкой').toBeGreaterThanOrEqual(500);

  // кадры: число плиток растёт по ходу стрима, и уже вошедшая плитка перерисовывается до его конца
  const counts = [...new Set(shots.map((s) => Object.keys(s.f).length))];
  const redrawn = Object.keys(shots.at(-1)!.f).filter((k) => k !== 'switchboard' && new Set(shots.map((s) => s.f[k]).filter(Boolean)).size > 1);
  console.log('кадров до конца стрима:', shots.length, '| число плиток по кадрам:', counts, '| перерисованы:', redrawn);
  expect(counts.length, 'плитки появляются в кадре по одной').toBeGreaterThanOrEqual(3);
  expect(redrawn.length, 'кадр плитки меняется по ходу стрима').toBeGreaterThan(0);
});
