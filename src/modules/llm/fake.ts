// --fake-llm (SPEC §4.4): streams from fixtures/llm, no network. Forbidden in production (R-19).
// The request is recognised via probe.jsonl (the query text is part of user): planner → plan-N, structured rows/args → stubs,
// otherwise — the recorded UI program. Scenario B (probe[2]) is a live-LLM recording on the current prompt (scenario-b-plan/ui-2, a pair),
// not probe: probe has the old prompt, and the runtime does not understand @Each with a lambda.
import { readFileSync } from 'node:fs';
import { anthropicProvider, type LlmProvider } from './provider.ts';

const read = (n: string) => readFileSync(new URL(`../../../fixtures/llm/${n}`, import.meta.url), 'utf8');
const lines = (s: string) => s.split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, string>);

type Props = Record<string, { type?: string }>;
const joined = (n: string) => lines(read(n)).map((l) => l.chunk!).join('');
const B = 2; // index of "Plan 3 days in Lisbon" in probe.jsonl
const KINDS = ['food', 'museums', 'nightlife', 'viewpoints']; // Poll options of program B: pool is filtered by kind == $vibe
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** pace — the recording's tempo (ttft_ms, total_ms from probe): the program streams over time, tiles do not arrive all at once (AC-1). */
export function createFakeLlm(o: { pace?: boolean } = {}): LlmProvider {
  const probe = lines(read('probe.jsonl')).filter((r) => r.model!.includes('haiku'));
  let cur = 4; // the "weird request" until the request is recognised
  return {
    async *stream({ user, schema }) {
      const props = ((schema as { properties?: Props } | undefined)?.properties ?? {}) as Props;
      const i = probe.findIndex((r) => user.includes(r.query!));
      if (i >= 0) cur = i;
      if ('mode' in props) for (const l of lines(read(cur === B ? 'scenario-b-plan-2.jsonl' : `plan-${cur}.jsonl`))) yield l.chunk!;
      else if ('rows' in props) {
        // numbers depend on the provider response text (user): different sets give different scores; ponytail: a deterministic hash, not extraction
        const h = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
        const row = (props.rows as unknown as { items: { properties: Props } }).items.properties;
        const names = /items = \[(.*)\]/.exec(probe[cur]!.text!)?.[1]?.split(', ').map((s) => s.replace(/"/g, '')) ?? ['A', 'B', 'C'];
        yield JSON.stringify({ rows: names.map((n, k) => Object.fromEntries(Object.entries(row).map(([key, v]) =>
          [key, key === 'item' || key === 'name' ? n : key === 'kind' ? KINDS[k % 4]
            : key === 'currency' ? 'USD'
            : key === 'lat' ? 38.7 + k / 100 : key === 'lng' ? -9.14 + k / 100 // Lisbon: MapView pins in frame
            : v.type === 'number' ? 1 + (h(user + n + key) % 9) : `${key} ${k}`]))) });
      } else if (schema || user.startsWith('Arguments:')) { // mapArgs comes without schema (A-12): not a UI program
        // required input-schema fields are filled with "x" — otherwise mapArgs (required check) would return null for every fake tool
        let sch: Record<string, { required?: string[] }> = {};
        try { sch = JSON.parse(user.slice(user.indexOf('Input schema: ') + 14)); } catch { /* no schema — {} */ }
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

/** `--fake-llm` → the fake; forbidden in production. */
export function llmFromEnv(argv: string[], env: Record<string, string | undefined>): LlmProvider {
  if (argv.includes('--fake-llm')) {
    if (env.NODE_ENV === 'production') throw new Error('--fake-llm is forbidden in production');
    const f = createFakeLlm({ pace: true });
    return { stream: (a) => { console.log('fake-llm: stream'); return f.stream(a); } }; // e2e-live AC-1 counts LLM calls
  }
  if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
  return anthropicProvider(env.ANTHROPIC_API_KEY);
}
