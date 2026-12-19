// npm run record -- --probe (S6) | --plan (5 фраз planner → fixtures/llm/plan-N.jsonl, строки {t,chunk})
// S6 probe:  (fetch к Messages API, stream; ключ из ANTHROPIC_API_KEY или .env корня)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { anthropicProvider, recordStream } from './provider.ts';
import { planRequest } from './planner.ts';

const MODELS: Record<string, object> = {
  'claude-haiku-5-5': { type: 'disabled' },
  'claude-sonnet-5-5': { type: 'between_tools' }, // API: на Sonnet 5.5 «мышление выключено» = between_tools, disabled даёт 400
};

const SYSTEM = `Ты генерируешь UI на OpenUI Lang. Только программа, без прозы и без markdown-ограждений.
Компоненты: BarChart(title, labels, values, unit, highlight), ComparisonCard(id, title, price, ...),
FilterToggle(label, $var, key, speech), VerdictBanner(title, amount, caption), Poll(question, options, $var),
PlaceCard(title, kind, ...). Функции: @Rank(rows, [extraRows], $kicked), @Filter(rows, field, op, value), @First, @Round, @Max, @Min.
Способности (Query): prices {items}, opinions {items, source}, places {city}.
Правила:
1. Первая строка — root = Call([...]) со всеми плитками по именам; не больше 7 плиток.
2. Каждая плитка — отдельный именованный statement; по одной ComparisonCard на сущность, id = каноническое имя.
3. Данные только через Query способностей; числа не выдумывать.
4. На каждый opinions-Query — FilterToggle с $-переменной, и она гейтит набор в @Rank.
5. Сравнение: $kicked = [], board = @Rank(...), графики и вердикт — от board.
6. План: Poll из 3 вариантов с $vibe, @Filter(places.rows, "kind", "==", $vibe).
7. speech у FilterToggle — фраза ≤ 60 символов из данных.
8. Без прозы, только программа.
Пример compare:
root = Call([bars, sony, bose, reddit_toggle, verdict])
$kicked = []
$reddit = true
items = ["Sony XM5", "Bose QC Ultra"]
prices = Query("prices", {items: items}, {rows: []})
reddit = Query("opinions", {items: items, source: "reddit"}, {rows: []})
board = @Rank(prices.rows, [$reddit ? reddit.rows : []], $kicked)
bars = BarChart("Value score", board.item, board.score, "/10", @First(board).item)
sony = ComparisonCard("Sony XM5", "Sony XM5", @First(@Filter(board, "item", "==", "Sony XM5")).price)
bose = ComparisonCard("Bose QC Ultra", "Bose QC Ultra", @First(@Filter(board, "item", "==", "Bose QC Ultra")).price)
reddit_toggle = FilterToggle("Reddit complaints", $reddit, "reddit", @First(reddit.rows).topComplaint)
verdict = VerdictBanner(@First(board).item + " wins", "$" + @Round(@Max(board.price) - @Min(board.price)), "saved")
Пример plan:
root = Call([vibe_poll, list, map_note])
$vibe = "food"
vibe_poll = Poll("Что хочется?", ["food", "museums", "nightlife"], $vibe)
places = Query("places", {city: "Lisbon"}, {rows: []})
list = PlaceCard("Lisbon", $vibe, @Filter(places.rows, "kind", "==", $vibe))
map_note = VerdictBanner("Lisbon", "3 days", "plan")`;

const QUERIES = [
  'Сравни Sony WH-1000XM5, AirPods Max и Bose QC Ultra',
  'Что лучше: iPhone 17 или Pixel 11?',
  'План на 3 дня в Лиссабоне',
  'Куда поехать на выходные в Токио',
  'асдф ??? сколько весит тишина в сравнении с борщом',
];

function loadKey(): string {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;
  const env = ['.env', '../../../.env'].find(existsSync);
  const m = env && /^ANTHROPIC_API_KEY=(.+)$/m.exec(readFileSync(env, 'utf8'));
  if (!m) throw new Error('ANTHROPIC_API_KEY не найден');
  return (m[1] ?? '').trim().replace(/^["']|["']$/g, '');
}

function validate(p: string, compare: boolean): string[] {
  const errs: string[] = [];
  const first = p.trim().split('\n')[0] ?? '';
  const root = /^root\s*=\s*Call\(\[(.*)\]\)/.exec(first);
  if (!root) errs.push('нет root');
  else if ((root[1] ?? '').split(',').filter((s) => s.trim()).length > 7) errs.push('>7 плиток');
  if (compare && !/FilterToggle\([^\n]*\$\w+/.test(p)) errs.push('нет FilterToggle с биндингом');
  if (/```/.test(p)) errs.push('markdown-ограждение');
  return errs;
}

async function run(key: string, model: string, query: string) {
  const t0 = performance.now();
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model, max_tokens: 2000, stream: true, thinking: MODELS[model],
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: query }],
    }),
  });
  if (!res.ok || !res.body) throw new Error(`${model} ${res.status} ${await res.text()}`);
  let text = '', ttft = 0, buf = '';
  const dec = new TextDecoder();
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const l of lines) {
      if (!l.startsWith('data: ')) continue;
      const ev = JSON.parse(l.slice(6)) as { type: string; delta: { type: string; text: string } };
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
        if (!ttft) ttft = performance.now() - t0;
        text += ev.delta.text;
      }
    }
  }
  return { ttft_ms: Math.round(ttft), total_ms: Math.round(performance.now() - t0), text };
}

if (process.argv.includes('--probe')) {
  const key = loadKey();
  const rows: object[] = [];
  for (const model of Object.keys(MODELS)) {
    for (const [i, query] of QUERIES.entries()) {
      const r = await run(key, model, query);
      const errors = validate(r.text, i < 2);
      rows.push({ model, query, ...r, errors, valid: !errors.length });
      console.log(model, i, `ttft=${r.ttft_ms} total=${r.total_ms}`, errors.join(';') || 'ok');
    }
  }
  writeFileSync('fixtures/llm/probe.jsonl', rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
}

if (process.argv.includes('--plan')) {
  const llm = anthropicProvider(loadKey());
  for (const [i, query] of QUERIES.entries()) {
    writeFileSync(`fixtures/llm/plan-${i}.jsonl`, await recordStream(llm.stream(planRequest(query))));
    console.log('plan', i, query);
  }
}
