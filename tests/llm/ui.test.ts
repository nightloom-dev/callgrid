import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractRows, mapArgs } from '../../src/modules/llm/extract.ts';
import { replayFile, replayProvider, type LlmProvider } from '../../src/modules/llm/provider.ts';
import { generateUi, uiPrompt, type UiRequest } from '../../src/modules/llm/ui.ts';

// recording of the real model answer to a compare request (S6, fixtures/llm/probe.jsonl)
const probe = readFileSync('fixtures/llm/probe.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { text: string });
const program = probe[0]!.text;
const chunks = (s: string) => replayProvider(s.match(/[\s\S]{1,40}/g)!.map((chunk, t) => JSON.stringify({ t, chunk })).join('\n'));

const req: UiRequest = {
  system: 'SYS',
  query: 'Compare Sony XM5 and Bose',
  plan: { domain: 'compare', title: 'Headphones', items: ['Sony XM5', 'Bose QC Ultra'] },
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
  it('streams the program in chunks, joined = recording', async () => {
    const got = await all(generateUi(chunks(program), req));
    expect(got.length).toBeGreaterThan(1);
    expect(got.join('')).toBe(program);
    expect(got.join('').split('\n')[0]).toMatch(/^root = Call\(\[/);
  });

  it('prompt: items, capabilities with status, no current program in new', () => {
    const p = uiPrompt(req);
    expect(p).toContain('["Sony XM5","Bose QC Ultra"]');
    expect(p).toContain('- prices {"items":["Sony XM5","Bose QC Ultra"]} [admitted]');
    expect(p).toContain('[pending]');
    expect(p).not.toContain('Current program');
    expect(p).toContain(': English.');
    expect(uiPrompt({ ...req, query: 'Сравни А и Б' })).toContain(': Russian.'); // Cyrillic request → Russian tile text
  });

  it('edit mode: the current program is in the request, system and limit are passed', async () => {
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
    expect(seen?.user).toContain('Current program (return a patch):\nroot = Call([a])');
  });
});

describe('extractRows', () => {
  const output = JSON.parse(readFileSync('fixtures/monid/run-reddit-search.json', 'utf8')).output;
  it('rows without evidence are dropped (R-28)', async () => {
    const rows = await extractRows(replayFile('fixtures/llm/extract-opinions.jsonl'), 'opinions', output);
    expect(rows.map((r) => r.item)).toEqual(['Sony XM5']);
  });
  it('truncates output to 12 KB', async () => {
    let user = '';
    const spy: LlmProvider = { stream: (r) => ((user = r.user), replayProvider('{"t":0,"chunk":"{\\"rows\\":[]}"}').stream(r)) };
    expect(await extractRows(spy, 'opinions', 'x'.repeat(50_000))).toEqual([]);
    expect(user.length).toBeLessThan(12 * 1024 + 100);
  });
  it('prose around the JSON object does not get in the way', async () => {
    const prose = JSON.stringify({ t: 0, chunk: 'Here are the rows:\n```json\n{"rows":[{"item":"a","price":1,"currency":"USD","store":"s","evidence":"e"}]}\n```' });
    expect((await extractRows(replayProvider(prose), 'prices', output)).map((r) => r.item)).toEqual(['a']);
  });
  it('prices: non-USD currency is dropped (case and "$" = USD)', async () => {
    const mk = (item: string, currency: string) => ({ item, price: 1, currency, store: 's', evidence: 'e' });
    const rows = [mk('a', 'USD'), mk('b', 'usd'), mk('c', '$'), mk('d', 'EUR'), mk('e', 'KRW')];
    const spy = replayProvider(JSON.stringify({ t: 0, chunk: JSON.stringify({ rows }) }));
    expect((await extractRows(spy, 'prices', output)).map((r) => r.item)).toEqual(['a', 'b', 'c']);
  });
  it('args.items: a foreign product is dropped, the request item reaches the prompt; sentiment clamped to 0..10', async () => {
    let user = '';
    const rows = [
      { item: 'AirPods Max', sentiment: 0.6, mentions: 1, topComplaint: '', evidence: 'e' },
      { item: 'AirPods Max', sentiment: 42, mentions: 1, topComplaint: '', evidence: 'e' },
      { item: 'Case', sentiment: 5, mentions: 1, topComplaint: '', evidence: 'e' },
    ];
    const spy: LlmProvider = { stream: (r) => ((user = r.user), replayProvider(JSON.stringify({ t: 0, chunk: JSON.stringify({ rows }) })).stream(r)) };
    const out = await extractRows(spy, 'opinions', output, { items: ['AirPods Max'] });
    expect(user).toContain('["AirPods Max"]');
    expect(out.map((r) => [r.item, r.sentiment])).toEqual([['AirPods Max', 0.6], ['AirPods Max', 10]]);
  });
  it('LLM failure or garbage throws (lobby → failover); empty output → []', async () => {
    await expect(extractRows(replayProvider('{"t":0,"chunk":"not json"}'), 'prices', output)).rejects.toThrow();
    const down: LlmProvider = { stream: () => ({ [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new Error('529')) }) }) };
    await expect(extractRows(down, 'prices', output)).rejects.toThrow('529');
    expect(await extractRows(replayProvider('{"t":0,"chunk":"{}"}'), 'prices', null)).toEqual([]);
  });

  it('args.kinds (places): a kind outside the list is dropped, the list is in the prompt; without kinds — as is', async () => {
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
  it('prompt: places in English, Latin script (Russian input example)', async () => {
    let system = '';
    const spy: LlmProvider = { stream: (r) => ((system = r.system), replayProvider('{"t":0,"chunk":"{}"}').stream(r)) };
    await mapArgs(spy, { place: 'Лиссабон' }, {});
    expect(system).toContain('in Latin script (Lisbon, not «Лиссабон»)');
  });
  it('JSON object → input; invalid → null', async () => {
    const ok = replayProvider('{"t":0,"chunk":"{\\"queryParams\\":{\\"query\\":\\"Sony XM5\\"}}"}');
    expect(await mapArgs(ok, { items: ['Sony XM5'] }, {})).toEqual({ queryParams: { query: 'Sony XM5' } });
    expect(await mapArgs(replayProvider('{"t":0,"chunk":"[1]"}'), {}, {})).toBeNull();
    const fenced = JSON.stringify({ t: 0, chunk: '```json\n{"body":{"q":1}}\n```' });
    expect(await mapArgs(replayProvider(fenced), {}, {})).toEqual({ body: { q: 1 } });
    expect(await mapArgs(replayProvider('{"t":0,"chunk":"oops"}'), {}, {})).toBeNull();
    const prose = JSON.stringify({ t: 0, chunk: 'The schema is empty, so the result is:\n\n{"body":{},"queryParams":{}}\nDone.' });
    expect(await mapArgs(replayProvider(prose), {}, {})).toEqual({ body: {}, queryParams: {} });
  });
  const schema = { queryParams: { type: 'object', required: ['query'], properties: { query: { type: 'string' } } } };
  const reply = (o: object) => replayProvider(JSON.stringify({ t: 0, chunk: JSON.stringify(o) }));
  it('required empty/missing → null; placeholder → null; filled → passes', async () => {
    expect(await mapArgs(reply({ queryParams: {} }), {}, schema)).toBeNull();
    expect(await mapArgs(reply({ body: {} }), {}, schema)).toBeNull();
    expect(await mapArgs(reply({ queryParams: { query: ' ' } }), {}, schema)).toBeNull();
    expect(await mapArgs(reply({ queryParams: { query: '<URL or post id>' } }), {}, schema)).toBeNull();
    expect(await mapArgs(reply({ queryParams: { query: 'Sony XM5' } }), {}, schema)).toEqual({ queryParams: { query: 'Sony XM5' } });
  });
  it('gl/hl from the schema: default us/en, model-set values untouched, not added when the schema has no gl', async () => {
    const geo = { queryParams: { type: 'object', properties: { query: {}, gl: {}, hl: {} } } };
    expect(await mapArgs(reply({ queryParams: { query: 'q' } }), {}, geo)).toEqual({ queryParams: { query: 'q', gl: 'us', hl: 'en' } });
    expect(await mapArgs(reply({ queryParams: { query: 'q', gl: 'de', hl: '' } }), {}, geo)).toEqual({ queryParams: { query: 'q', gl: 'de', hl: 'en' } });
    expect(await mapArgs(reply({ body: { query: 'q' } }), {}, { body: { properties: { gl: {} } } })).toEqual({ body: { query: 'q', gl: 'us' } });
    expect(await mapArgs(reply({ queryParams: { query: 'q' } }), {}, schema)).toEqual({ queryParams: { query: 'q' } });
  });
});

it('extractRows: text-field language follows the user request, as an explicit line', async () => {
  const users: string[] = [];
  const spy: LlmProvider = { stream: (r) => (users.push(r.user), replayProvider('{"t":0,"chunk":"{\\"rows\\":[]}"}').stream(r)) };
  await extractRows(spy, 'opinions', 'some reddit text', undefined, 'Compare A and B');
  await extractRows(spy, 'opinions', 'some reddit text');
  expect(users[0]).toContain('Language of text fields (evidence, topComplaint, etc.): English.');
  expect(users[1]).not.toContain('Language of text fields');
});
