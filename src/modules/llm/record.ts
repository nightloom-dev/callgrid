// npm run record -- --probe (S6) | --plan (5 planner phrases → fixtures/llm/plan-N.jsonl, {t,chunk} lines)
// --system <file> — the production prompt (buildSystemPrompt); without it — the draft SYSTEM
// S6 probe: --probe runs 5 queries per model via anthropicProvider; key from ANTHROPIC_API_KEY or the root .env
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { anthropicProvider, recordStream, type LlmProvider } from './provider.ts';
import { planRequest } from './planner.ts';

const MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-5'];

const SYSTEM = `You generate UI in OpenUI Lang. Program only, no prose and no markdown fences.
Components: BarChart(title, labels, values, unit, highlight), ComparisonCard(id, title, price, ...),
FilterToggle(label, $var, key, speech), VerdictBanner(title, amount, caption), Poll(question, options, $var),
PlaceCard(title, kind, ...). Functions: @Rank(rows, [extraRows], $kicked), @Filter(rows, field, op, value), @First, @Round, @Max, @Min.
Capabilities (Query): prices {items}, opinions {items, source}, places {city}.
Rules:
1. The first line is root = Call([...]) with all tiles by name; at most 7 tiles.
2. Each tile is a separate named statement; one ComparisonCard per entity, id = canonical name.
3. Data only via capability Queries; never invent numbers.
4. Every opinions Query gets a FilterToggle with a $-variable, and it gates that set in @Rank.
5. Comparison: $kicked = [], board = @Rank(...), charts and verdict come from board.
6. Plan: a Poll of 3 options with $vibe, @Filter(places.rows, "kind", "==", $vibe).
7. FilterToggle speech is a phrase of ≤ 60 characters from the data.
8. No prose, program only.
Example compare:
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
Example plan:
root = Call([vibe_poll, list, map_note])
$vibe = "food"
vibe_poll = Poll("What do you feel like?", ["food", "museums", "nightlife"], $vibe)
places = Query("places", {city: "Lisbon"}, {rows: []})
list = PlaceCard("Lisbon", $vibe, @Filter(places.rows, "kind", "==", $vibe))
map_note = VerdictBanner("Lisbon", "3 days", "plan")`;

const QUERIES = [
  'Compare Sony WH-1000XM5, AirPods Max and Bose QC Ultra',
  'Which is better: iPhone 17 or Pixel 11?',
  'Plan 3 days in Lisbon',
  'Where to go for a weekend in Tokyo',
  'asdf ??? how much does silence weigh compared to borscht',
];

function loadKey(): string {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;
  const env = ['.env', '../../../.env'].find(existsSync);
  const m = env && /^ANTHROPIC_API_KEY=(.+)$/m.exec(readFileSync(env, 'utf8'));
  if (!m) throw new Error('ANTHROPIC_API_KEY not found');
  return (m[1] ?? '').trim().replace(/^["']|["']$/g, '');
}

function validate(p: string, compare: boolean): string[] {
  const errs: string[] = [];
  const first = p.trim().split('\n')[0] ?? '';
  const root = /^root\s*=\s*Call\(\[(.*)\]\)/.exec(first);
  if (!root) errs.push('no root');
  else if ((root[1] ?? '').split(',').filter((s) => s.trim()).length > 7) errs.push('>7 tiles');
  if (compare && !/FilterToggle\([^\n]*\$\w+/.test(p)) errs.push('no FilterToggle with a binding');
  if (/```/.test(p)) errs.push('markdown fence');
  return errs;
}

const sysFile = process.argv[process.argv.indexOf('--system') + 1];
const system = process.argv.includes('--system') && sysFile ? readFileSync(sysFile, 'utf8') : SYSTEM;

async function run(llm: LlmProvider, model: string, query: string) {
  const t0 = performance.now();
  let text = '', ttft = 0;
  for await (const chunk of llm.stream({ model, system, user: query, maxTokens: 2000 })) {
    if (!ttft) ttft = performance.now() - t0;
    text += chunk;
  }
  return { ttft_ms: Math.round(ttft), total_ms: Math.round(performance.now() - t0), text };
}

if (process.argv.includes('--probe')) {
  const llm = anthropicProvider(loadKey());
  const rows: object[] = [];
  for (const model of MODELS) {
    for (const [i, query] of QUERIES.entries()) {
      const r = await run(llm, model, query);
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
