import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractRows, mapArgs } from '../../src/modules/llm/extract.ts';
import { replayFile, replayProvider, type LlmProvider } from '../../src/modules/llm/provider.ts';
import { generateUi, uiPrompt, type UiRequest } from '../../src/modules/llm/ui.ts';

// запись настоящего ответа модели на compare-запрос (S6, fixtures/llm/probe.jsonl)
const probe = readFileSync('fixtures/llm/probe.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { text: string });
const program = probe[0]!.text;
const chunks = (s: string) => replayProvider(s.match(/[\s\S]{1,40}/g)!.map((chunk, t) => JSON.stringify({ t, chunk })).join('\n'));

const req: UiRequest = {
  system: 'SYS',
  query: 'Сравни Sony XM5 и Bose',
  plan: { domain: 'compare', title: 'Наушники', items: ['Sony XM5', 'Bose QC Ultra'] },
  offered: [
    { capability: 'prices', args: { items: ['Sony XM5', 'Bose QC Ultra'] }, status: 'admitted' },
    { capability: 'opinions', args: { items: ['Sony XM5'], source: 'reddit' }, status: 'pending' },
  ],
};

async function all(it: AsyncIterable<string>) {
  const out: string[] = [];
  for await (const c of it) out.push(c);
  return out;
}

describe('generateUi', () => {
  it('отдаёт программу чанками, склейка = запись', async () => {
    const got = await all(generateUi(chunks(program), req));
    expect(got.length).toBeGreaterThan(1);
    expect(got.join('')).toBe(program);
    expect(got.join('').split('\n')[0]).toMatch(/^root = Call\(\[/);
  });

  it('промпт: items, способности со статусом, без текущей программы в new', () => {
    const p = uiPrompt(req);
    expect(p).toContain('["Sony XM5","Bose QC Ultra"]');
    expect(p).toContain('- prices {"items":["Sony XM5","Bose QC Ultra"]} [впущена]');
    expect(p).toContain('[ожидает]');
    expect(p).not.toContain('Текущая программа');
    expect(p).toContain(': Russian.');
    expect(uiPrompt({ ...req, query: 'Compare A and B' })).toContain(': English.');
  });

  it('edit mode: текущая программа в запросе, system и лимит передаются', async () => {
    let seen: Parameters<LlmProvider['stream']>[0] | undefined;
    const spy: LlmProvider = { stream: (r) => ((seen = r), replayFile('fixtures/llm/plan-4.jsonl').stream(r)) };
    process.env.LLM_MODEL_UI = 'claude-sonnet-5-5';
    try {
      await all(generateUi(spy, { ...req, current: 'root = Call([a])' }));
    } finally {
      delete process.env.LLM_MODEL_UI;
    }
    expect(seen?.model).toBe('claude-sonnet-5-5');
    expect(seen?.maxTokens).toBe(2500);
    expect(seen?.system).toBe('SYS');
    expect(seen?.user).toContain('Текущая программа (верни патч):\nroot = Call([a])');
  });
});

describe('extractRows', () => {
  const output = JSON.parse(readFileSync('fixtures/monid/run-reddit-search.json', 'utf8')).output;
  it('строки без evidence отбрасываются (R-28)', async () => {
    const rows = await extractRows(replayFile('fixtures/llm/extract-opinions.jsonl'), 'opinions', output);
    expect(rows.map((r) => r.item)).toEqual(['Sony XM5']);
  });
  it('обрезает output до 12 КБ', async () => {
    let user = '';
    const spy: LlmProvider = { stream: (r) => ((user = r.user), replayProvider('{"t":0,"chunk":"{\\"rows\\":[]}"}').stream(r)) };
    expect(await extractRows(spy, 'opinions', 'x'.repeat(50_000))).toEqual([]);
    expect(user.length).toBeLessThan(12 * 1024 + 100);
  });
  it('проза вокруг JSON-объекта не мешает', async () => {
    const prose = JSON.stringify({ t: 0, chunk: 'Вот строки:\n```json\n{"rows":[{"item":"a","price":1,"currency":"USD","store":"s","evidence":"e"}]}\n```' });
    expect((await extractRows(replayProvider(prose), 'prices', output)).map((r) => r.item)).toEqual(['a']);
  });
  it('prices: валюта не USD отбрасывается (регистр и «$» = USD)', async () => {
    const mk = (item: string, currency: string) => ({ item, price: 1, currency, store: 's', evidence: 'e' });
    const rows = [mk('a', 'USD'), mk('b', 'usd'), mk('c', '$'), mk('d', 'EUR'), mk('e', 'KRW')];
    const spy = replayProvider(JSON.stringify({ t: 0, chunk: JSON.stringify({ rows }) }));
    expect((await extractRows(spy, 'prices', output)).map((r) => r.item)).toEqual(['a', 'b', 'c']);
  });
  it('args.items: чужой товар отброшен, item из запроса попадает в промпт; sentiment зажат в 0..10', async () => {
    let user = '';
    const rows = [
      { item: 'AirPods Max', sentiment: 0.6, mentions: 1, topComplaint: '', evidence: 'e' },
      { item: 'AirPods Max', sentiment: 42, mentions: 1, topComplaint: '', evidence: 'e' },
      { item: 'Чехол', sentiment: 5, mentions: 1, topComplaint: '', evidence: 'e' },
    ];
    const spy: LlmProvider = { stream: (r) => ((user = r.user), replayProvider(JSON.stringify({ t: 0, chunk: JSON.stringify({ rows }) })).stream(r)) };
    const out = await extractRows(spy, 'opinions', output, { items: ['AirPods Max'] });
    expect(user).toContain('["AirPods Max"]');
    expect(out.map((r) => [r.item, r.sentiment])).toEqual([['AirPods Max', 0.6], ['AirPods Max', 10]]);
  });
  it('сбой LLM или мусор бросает (lobby → failover); пустой output → []', async () => {
    await expect(extractRows(replayProvider('{"t":0,"chunk":"не json"}'), 'prices', output)).rejects.toThrow();
    const down: LlmProvider = { stream: () => ({ [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new Error('529')) }) }) };
    await expect(extractRows(down, 'prices', output)).rejects.toThrow('529');
    expect(await extractRows(replayProvider('{"t":0,"chunk":"{}"}'), 'prices', null)).toEqual([]);
  });

  it('args.kinds (places): kind вне списка отброшен, список в промпте; без kinds — как есть', async () => {
    let user = '';
    const rows = [
      { name: 'A', kind: 'food', lat: 1, lng: 2, rating: 4, price: 1, evidence: 'e' },
      { name: 'B', kind: 'museums', lat: 1, lng: 2, rating: 4, price: 1, evidence: 'e' },
      { name: 'C', kind: 'restaurant/beer museum', lat: 1, lng: 2, rating: 4, price: 1, evidence: 'e' },
    ];
    const spy: LlmProvider = { stream: (r) => ((user = r.user), replayProvider(JSON.stringify({ t: 0, chunk: JSON.stringify({ rows }) })).stream(r)) };
    const out = await extractRows(spy, 'places', output, { kinds: ['food', 'museums'] });
    expect(user).toContain('["food","museums"]');
    expect(out.map((r) => r.kind)).toEqual(['food', 'museums']);
    expect((await extractRows(spy, 'places', output)).map((r) => r.name)).toEqual(['A', 'B', 'C']);
  });
});

describe('mapArgs', () => {
  it('промпт: места по-английски латиницей', async () => {
    let system = '';
    const spy: LlmProvider = { stream: (r) => ((system = r.system), replayProvider('{"t":0,"chunk":"{}"}').stream(r)) };
    await mapArgs(spy, { place: 'Лиссабон' }, {});
    expect(system).toContain('латиницей (Lisbon, не «Лиссабон»)');
  });
  it('JSON-объект → вход; невалид → null', async () => {
    const ok = replayProvider('{"t":0,"chunk":"{\\"queryParams\\":{\\"query\\":\\"Sony XM5\\"}}"}');
    expect(await mapArgs(ok, { items: ['Sony XM5'] }, {})).toEqual({ queryParams: { query: 'Sony XM5' } });
    expect(await mapArgs(replayProvider('{"t":0,"chunk":"[1]"}'), {}, {})).toBeNull();
    const fenced = JSON.stringify({ t: 0, chunk: '```json\n{"body":{"q":1}}\n```' });
    expect(await mapArgs(replayProvider(fenced), {}, {})).toEqual({ body: { q: 1 } });
    expect(await mapArgs(replayProvider('{"t":0,"chunk":"oops"}'), {}, {})).toBeNull();
    const prose = JSON.stringify({ t: 0, chunk: 'Схема пустая, поэтому результат:\n\n{"body":{},"queryParams":{}}\nГотово.' });
    expect(await mapArgs(replayProvider(prose), {}, {})).toEqual({ body: {}, queryParams: {} });
  });
  const schema = { queryParams: { type: 'object', required: ['query'], properties: { query: { type: 'string' } } } };
  const reply = (o: object) => replayProvider(JSON.stringify({ t: 0, chunk: JSON.stringify(o) }));
  it('required пусто/отсутствует → null; плейсхолдер → null; заполнено → проходит', async () => {
    expect(await mapArgs(reply({ queryParams: {} }), {}, schema)).toBeNull();
    expect(await mapArgs(reply({ body: {} }), {}, schema)).toBeNull();
    expect(await mapArgs(reply({ queryParams: { query: ' ' } }), {}, schema)).toBeNull();
    expect(await mapArgs(reply({ queryParams: { query: '<URL или id поста>' } }), {}, schema)).toBeNull();
    expect(await mapArgs(reply({ queryParams: { query: 'Sony XM5' } }), {}, schema)).toEqual({ queryParams: { query: 'Sony XM5' } });
  });
  it('gl/hl из схемы: по умолчанию us/en, заданное моделью не трогаем, без gl в схеме не добавляем', async () => {
    const geo = { queryParams: { type: 'object', properties: { query: {}, gl: {}, hl: {} } } };
    expect(await mapArgs(reply({ queryParams: { query: 'q' } }), {}, geo)).toEqual({ queryParams: { query: 'q', gl: 'us', hl: 'en' } });
    expect(await mapArgs(reply({ queryParams: { query: 'q', gl: 'de', hl: '' } }), {}, geo)).toEqual({ queryParams: { query: 'q', gl: 'de', hl: 'en' } });
    expect(await mapArgs(reply({ body: { query: 'q' } }), {}, { body: { properties: { gl: {} } } })).toEqual({ body: { query: 'q', gl: 'us' } });
    expect(await mapArgs(reply({ queryParams: { query: 'q' } }), {}, schema)).toEqual({ queryParams: { query: 'q' } });
  });
});

it('extractRows: язык текстовых полей — по запросу пользователя, явной строкой', async () => {
  const users: string[] = [];
  const spy: LlmProvider = { stream: (r) => (users.push(r.user), replayProvider('{"t":0,"chunk":"{\\"rows\\":[]}"}').stream(r)) };
  await extractRows(spy, 'opinions', 'some reddit text', undefined, 'Compare A and B');
  await extractRows(spy, 'opinions', 'some reddit text');
  expect(users[0]).toContain('Language of text fields (evidence, topComplaint, etc.): English.');
  expect(users[1]).not.toContain('Language of text fields');
});
