// --fake-llm (SPEC §4.4): стримы из fixtures/llm без сети. В проде запрещён (R-19).
// Запрос узнаётся по probe.jsonl (текст запроса входит в user): planner → plan-N, structured rows/args → заглушки,
// иначе — записанная программа UI. Сценарий Б (probe[2]) — запись живого LLM на текущем промпте (scenario-b-plan/ui-2, пара),
// а не probe: у probe старый промпт, @Each с лямбдой рантайм не понимает.
import { readFileSync } from 'node:fs';
import { anthropicProvider, type LlmProvider } from './provider.ts';

const read = (n: string) => readFileSync(new URL(`../../../fixtures/llm/${n}`, import.meta.url), 'utf8');
const lines = (s: string) => s.split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, string>);

type Props = Record<string, { type?: string }>;
const joined = (n: string) => lines(read(n)).map((l) => l.chunk!).join('');
const B = 2; // индекс «План на 3 дня в Лиссабоне» в probe.jsonl
const KINDS = ['food', 'museums', 'nightlife', 'viewpoints']; // варианты Poll программы Б: фильтр pool по kind == $vibe
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** pace — темп записи (ttft_ms, total_ms из probe): программа идёт по ходу, плитки входят не разом (AC-1). */
export function createFakeLlm(o: { pace?: boolean } = {}): LlmProvider {
  const probe = lines(read('probe.jsonl')).filter((r) => r.model!.includes('haiku'));
  let cur = 4; // «странный запрос» — пока запрос не узнан
  return {
    async *stream({ user, schema }) {
      const props = ((schema as { properties?: Props } | undefined)?.properties ?? {}) as Props;
      const i = probe.findIndex((r) => user.includes(r.query!));
      if (i >= 0) cur = i;
      if ('mode' in props) for (const l of lines(read(cur === B ? 'scenario-b-plan-2.jsonl' : `plan-${cur}.jsonl`))) yield l.chunk!;
      else if ('rows' in props) {
        // числа зависят от текста ответа провайдера (user): разные наборы — разные оценки; ponytail: детерминированный хэш, не извлечение
        const h = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
        const row = (props.rows as unknown as { items: { properties: Props } }).items.properties;
        const names = /items = \[(.*)\]/.exec(probe[cur]!.text!)?.[1]?.split(', ').map((s) => s.replace(/"/g, '')) ?? ['A', 'B', 'C'];
        yield JSON.stringify({ rows: names.map((n, k) => Object.fromEntries(Object.entries(row).map(([key, v]) =>
          [key, key === 'item' || key === 'name' ? n : key === 'kind' ? KINDS[k % 4]
            : key === 'currency' ? 'USD'
            : key === 'lat' ? 38.7 + k / 100 : key === 'lng' ? -9.14 + k / 100 // Лиссабон: пины MapView в кадре
            : v.type === 'number' ? 1 + (h(user + n + key) % 9) : `${key} ${k}`]))) });
      } else if (schema || user.startsWith('Аргументы:')) { // mapArgs идёт без schema (A-12): не программа UI
        // required-поля схемы входа заполняем «x» — иначе mapArgs (проверка required) вернул бы null на любом фейковом инструменте
        let sch: Record<string, { required?: string[] }> = {};
        try { sch = JSON.parse(user.slice(user.indexOf('Схема входа: ') + 13)); } catch { /* нет схемы — {} */ }
        yield JSON.stringify(Object.fromEntries(Object.entries(sch).filter(([, v]) => v?.required?.length).map(([k, v]) => [k, Object.fromEntries(v.required!.map((f) => [f, 'x']))])));
      }
      else {
        const r = probe[cur]!, text = cur === B ? joined('scenario-b-ui-2.jsonl') : r.text!;
        const gap = o.pace ? (Number(r.total_ms) - Number(r.ttft_ms)) / Math.ceil(text.length / 40) : 0;
        if (o.pace) await sleep(Number(r.ttft_ms));
        for (let p = 0; p < text.length; p += 40) { if (gap) await sleep(gap); yield text.slice(p, p + 40); }
      }
    },
  };
}

/** `--fake-llm` → фейк; в проде запрещён. */
export function llmFromEnv(argv: string[], env: Record<string, string | undefined>): LlmProvider {
  if (argv.includes('--fake-llm')) {
    if (env.NODE_ENV === 'production') throw new Error('--fake-llm запрещён в проде');
    const f = createFakeLlm({ pace: true });
    return { stream: (a) => { console.log('fake-llm: stream'); return f.stream(a); } }; // e2e-live AC-1 считает вызовы LLM
  }
  if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY не задан');
  return anthropicProvider(env.ANTHROPIC_API_KEY);
}
