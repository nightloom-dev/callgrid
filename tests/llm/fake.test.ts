import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeLlm } from '../../src/modules/llm/fake.ts';

const probe = JSON.parse(readFileSync(new URL('../../fixtures/llm/probe.jsonl', import.meta.url), 'utf8').split('\n')[0]!) as
  { query: string; text: string; ttft_ms: number };
const all = async (it: AsyncIterable<string>) => { let s = ''; for await (const c of it) s += c; return s; };

describe('--fake-llm', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('mapArgs (без schema, user «Аргументы: …») получает {}, а не программу UI', async () => {
    const llm = createFakeLlm();
    expect(await all(llm.stream({ system: '', user: `Пользователь: ${probe.query}` } as never))).toBe(probe.text);
    expect(await all(llm.stream({ system: '', user: 'Аргументы: {"items":["Sony"]}\nСхема входа: {}' } as never))).toBe('{}');
  });

  it('pace: первый кусок программы — не раньше ttft_ms записи', async () => {
    vi.useFakeTimers();
    const it = createFakeLlm({ pace: true }).stream({ system: '', user: probe.query } as never)[Symbol.asyncIterator]();
    let first: string | undefined;
    void it.next().then((r) => { first = r.value as string; });
    await vi.advanceTimersByTimeAsync(probe.ttft_ms - 1);
    expect(first).toBeUndefined();
    await vi.advanceTimersByTimeAsync(probe.ttft_ms);
    expect(first).toBe(probe.text.slice(0, 40));
  });

  it('сценарий Б: программа и план — записи текущего промпта (@Each со строкой), строки places с kind из Poll', async () => {
    const llm = createFakeLlm();
    const user = 'План на 3 дня в Лиссабоне';
    const plan = JSON.parse(await all(llm.stream({ system: '', user, schema: { properties: { mode: {} } } } as never)));
    expect(plan.needs.map((n: { capability: string }) => n.capability)).toContain('prices');
    const ui = await all(llm.stream({ system: '', user } as never));
    expect(ui).toContain('@Each(pool, "p",');
    expect(ui).not.toMatch(/=>/);
    const schema = { properties: { rows: { items: { properties: { name: { type: 'string' }, kind: { type: 'string' }, lat: { type: 'number' } } } } } };
    const { rows } = JSON.parse(await all(llm.stream({ system: '', user: 'places', schema } as never)));
    expect(rows.map((r: { kind: string }) => r.kind)).toEqual(['food', 'museums', 'nightlife']);
  });
});
