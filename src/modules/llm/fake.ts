// --fake-llm (SPEC §4.4): стримы из fixtures/llm без сети. В проде запрещён (R-19).
// Запрос узнаётся по probe.jsonl (текст запроса входит в user): planner → plan-N, structured rows/args → заглушки,
// иначе — записанная программа UI.
import { readFileSync } from 'node:fs';
import { anthropicProvider, type LlmProvider } from './provider.ts';

const read = (n: string) => readFileSync(new URL(`../../../fixtures/llm/${n}`, import.meta.url), 'utf8');
const lines = (s: string) => s.split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, string>);

type Props = Record<string, { type?: string }>;

export function createFakeLlm(): LlmProvider {
  const probe = lines(read('probe.jsonl')).filter((r) => r.model!.includes('haiku'));
  let cur = 4; // «странный запрос» — пока запрос не узнан
  return {
    async *stream({ user, schema }) {
      const props = ((schema as { properties?: Props } | undefined)?.properties ?? {}) as Props;
      const i = probe.findIndex((r) => user.includes(r.query!));
      if (i >= 0) cur = i;
      if ('mode' in props) for (const l of lines(read(`plan-${cur}.jsonl`))) yield l.chunk!;
      else if ('rows' in props) {
        // числа зависят от текста ответа провайдера (user): разные наборы — разные оценки; ponytail: детерминированный хэш, не извлечение
        const h = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
        const row = (props.rows as unknown as { items: { properties: Props } }).items.properties;
        const names = /items = \[(.*)\]/.exec(probe[cur]!.text!)?.[1]?.split(', ').map((s) => s.replace(/"/g, '')) ?? ['A', 'B', 'C'];
        yield JSON.stringify({ rows: names.map((n, k) => Object.fromEntries(Object.entries(row).map(([key, v]) =>
          [key, key === 'item' || key === 'name' ? n : v.type === 'number' ? 1 + (h(user + n + key) % 9) : `${key} ${k}`]))) });
      } else if (schema) yield '{}';
      else for (let p = 0; p < probe[cur]!.text!.length; p += 40) yield probe[cur]!.text!.slice(p, p + 40);
    },
  };
}

/** `--fake-llm` → фейк; в проде запрещён. */
export function llmFromEnv(argv: string[], env: Record<string, string | undefined>): LlmProvider {
  if (argv.includes('--fake-llm')) {
    if (env.NODE_ENV === 'production') throw new Error('--fake-llm запрещён в проде');
    return createFakeLlm();
  }
  if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY не задан');
  return anthropicProvider(env.ANTHROPIC_API_KEY);
}
