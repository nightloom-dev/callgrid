import { describe, expect, it } from 'vitest';
import { plan, planRequest, warmPlanner } from '../../src/modules/llm/planner.ts';
import { recordStream, replayFile, replayProvider } from '../../src/modules/llm/provider.ts';

const fx = (i: number) => replayFile(`fixtures/llm/plan-${i}.jsonl`);

describe('planner на записях', () => {
  it('в системном промпте — язык запроса для title и why', () => {
    expect(planRequest('q').system).toContain('title и why — на языке запроса');
    expect(planRequest('Compare A and B').user).toContain('Language of title and why: English');
    expect(planRequest('Сравни А и Б').user).toContain('Language of title and why: Russian');
  });

  it('сравнение: prices + opinions, discover и items', async () => {
    const p = await plan(fx(0), 'Сравни Sony WH-1000XM5, AirPods Max и Bose QC Ultra');
    expect(p?.domain).toBe('compare');
    expect(p?.needs.map((n) => n.capability)).toEqual(expect.arrayContaining(['prices', 'opinions']));
    expect(p?.needs.every((n) => n.discover.length > 0)).toBe(true);
    expect(p?.items?.length).toBe(3);
    const op = p!.needs.find((n) => n.capability === 'opinions')!.args as { items?: string[]; source?: string };
    expect(op.items?.length).toBeGreaterThan(0);
    expect(['reddit', 'youtube', 'web']).toContain(op.source);
  });

  it.each([1, 2, 3])('фраза %i даёт валидный план', async (i) => {
    const p = await plan(fx(i), 'q');
    expect(p).not.toBeNull();
    expect(p!.needs.length).toBeLessThanOrEqual(4);
  });

  it('странный запрос: domain other, needs пуст', async () => {
    const p = await plan(fx(4), 'q');
    expect(p?.domain).toBe('other');
    expect(p?.needs).toEqual([]);
  });

  it('плана-поездки: places', async () => {
    expect((await plan(fx(2), 'q'))?.needs.some((n) => n.capability === 'places')).toBe(true);
  });
});

describe('повтор и отказ', () => {
  const bad = replayProvider('{"t":1,"chunk":"не json"}\n');
  it('один повтор: первый невалиден, второй ок', async () => {
    const good = fx(0);
    let n = 0;
    const llm = { stream: (r: Parameters<typeof good.stream>[0]) => (n++ === 0 ? bad : good).stream(r) };
    expect(await plan(llm, 'q')).not.toBeNull();
    expect(n).toBe(2);
  });
  it('два невалидных → null', async () => {
    expect(await plan(bad, 'q')).toBeNull();
  });
  it('невалидная форма (capability вне списка) → null', async () => {
    const llm = replayProvider(
      JSON.stringify({ t: 1, chunk: '{"mode":"new","domain":"compare","title":"x","needs":[{"capability":"zzz","args":{},"discover":"d","why":"w"}]}' }),
    );
    expect(await plan(llm, 'q')).toBeNull();
  });
});

it('recordStream пишет {t,chunk}, replay возвращает чанки', async () => {
  async function* src() {
    yield 'a';
    yield 'b';
  }
  const jsonl = await recordStream(src());
  const rows = jsonl.trim().split('\n').map((l) => JSON.parse(l) as { t: number; chunk: string });
  expect(rows.map((r) => r.chunk)).toEqual(['a', 'b']);
  expect(typeof rows[0]!.t).toBe('number');
  let out = '';
  for await (const c of replayProvider(jsonl).stream({ system: '', user: '' })) out += c;
  expect(out).toBe('ab');
});

describe('warmPlanner', () => {
  it('шлёт один запрос со схемой плана и maxTokens 1; ошибку глотает', async () => {
    const reqs: Parameters<ReturnType<typeof fx>['stream']>[0][] = [];
    await warmPlanner({ stream: (r) => (reqs.push(r), fx(0).stream(r)) });
    expect(reqs).toHaveLength(1);
    expect(reqs[0]!.maxTokens).toBe(1);
    expect(reqs[0]!.schema).toBeDefined();
    let closed = false;
    const it = { next: async () => ({ done: false as const, value: 'x' }), return: async () => ((closed = true), { done: true as const, value: undefined }) };
    await warmPlanner({ stream: () => ({ [Symbol.asyncIterator]: () => it }) });
    expect(closed).toBe(true);
    const boom = { stream: () => { throw new Error('net'); } };
    await expect(warmPlanner(boom)).resolves.toBeUndefined();
  });
});
