import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fitCardWords } from '../../src/modules/tiles/card.ts';
import type { TileSpec } from '../../src/contracts/tiles.ts';

// AC-18: ≤ 12 слов на плитке. Считаем видимые слова ComparisonCard (SPEC §7):
// имя, цена, оценка, бейдж и 2+2 чипа. Switchboard — по A-8 лимит на строку, тут не считается.
const words = (...s: (string | number | undefined)[]): number =>
  s.filter((x) => x !== undefined).join(' ').split(/\s+/).filter(Boolean).length;

const cards = (file: string): TileSpec[] => {
  const last = new Map<string, TileSpec>();
  for (const l of readFileSync(`src/contracts/fixtures/${file}`, 'utf8').split('\n').filter(Boolean)) {
    const m = JSON.parse(l).msg;
    if (m.t === 'tile.upsert' && m.tile.kind === 'ComparisonCard') last.set(m.tile.key, m.tile);
  }
  return [...last.values()];
};
const count = (t: TileSpec): number => {
  const p = t.props as { name: string; pros: string[]; cons: string[]; price?: number; score?: number; badge?: string };
  return words(p.name, ...p.pros, ...p.cons, p.price, p.score, p.badge);
};

describe('AC-18 ≤ 12 слов на плитке ComparisonCard (фикстуры, после fitCardWords)', () => {
  it.each(['scenario-a.jsonl', 'scenario-b.jsonl'])('%s: карточки есть, все ≤ 12', (f) => {
    const c = cards(f);
    expect(c.length).toBeGreaterThan(0);
    for (const t of c) expect(count({ ...t, props: fitCardWords(t.props as never) })).toBeLessThanOrEqual(12);
  });
  it('Sony (13 слов) теряет только чип, имя цело', () => {
    const t = cards('scenario-a.jsonl').find((c) => c.key === 'sony')!;
    const p = t.props as { name: string };
    expect(count(t)).toBe(13);
    expect(fitCardWords(t.props as never).name).toBe(p.name);
  });
  it('длинное имя без чипов режется до 2 слов', () => {
    const p = fitCardWords({ name: 'a b c d e f g h i j k l m n', pros: ['x y'], cons: [] } as never);
    expect(p.pros).toEqual([]);
    expect(p.name).toBe('a b');
  });
});
