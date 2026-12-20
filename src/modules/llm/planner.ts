// Planner (SPEC §5.2): one LLM_MODEL_FAST call with structured output; an invalid answer → one retry.
import { type Capability, type CapabilityArgs, type Plan, parsePlan } from '../../contracts/index.ts';
import type { LlmProvider } from './provider.ts';
import { queryLang } from './ui.ts';

export type { Plan };

const CAPABILITIES = ['prices', 'opinions', 'weather', 'places', 'search'] as const satisfies readonly Capability[];

const str = { type: 'string' };
const strs = { type: 'array', items: str };
// args per capability — SPEC §5.5 inputs
// args keys are tied to CapabilityArgs by type: contract drift will not compile
const ARGS: { [C in Capability]: Record<keyof CapabilityArgs[C], object> } = {
  prices: { items: strs },
  opinions: { items: strs, source: { enum: ['reddit', 'youtube', 'web'] } },
  weather: { city: str, days: { type: 'integer' } },
  places: { city: str, kinds: strs },
  search: { q: str },
};
const need = (c: Capability) => ({
  type: 'object',
  additionalProperties: false,
  required: ['capability', 'args', 'discover', 'why'],
  properties: {
    capability: { enum: [c] },
    args: { type: 'object', additionalProperties: false, required: Object.keys(ARGS[c]), properties: ARGS[c] },
    discover: str,
    why: str,
  },
});

const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['mode', 'domain', 'title', 'needs'],
  properties: {
    mode: { enum: ['new', 'patch'] },
    domain: { enum: ['compare', 'plan', 'other'] },
    title: str,
    needs: { type: 'array', items: { anyOf: CAPABILITIES.map(need) } },
    items: strs,
  },
};

const DESCRIPTIONS: Record<Capability, string> = {
  prices: 'product prices; args {items}',
  opinions: 'reviews and complaints; args {items, source: reddit|youtube|web}',
  weather: 'weather; args {city, days}',
  places: 'city places; args {city, kinds[] — food, museums, nightlife…}',
  search: 'general web search; args {q}',
};

const SYSTEM = `You are the planner of a voice agent. Return a JSON plan for the user's request.
mode: "new" — a new program, "patch" — an edit of the current one (by tile names). domain: compare (product comparison),
plan (trip/planning), other (not understood/off-topic; needs empty). title — a heading of ≤4 words.
needs — the minimum capabilities (≤3) to answer, no duplicates; discover — an English phrase of ≤4 words to find a tool in the catalog
(e.g. "reddit search posts comments", product prices — "google shopping prices"); no brands or product names in discover — with them the catalog returns unrelated tools (exchanges, hotels); why — the reason, ≤4 words. title and why — in the language of the user's request. items — canonical names of the request's entities.
Capabilities:
${CAPABILITIES.map((c) => `- ${c}: ${DESCRIPTIONS[c]}`).join('\n')}`;

export const planRequest = (query: string, tileNames: string[] = []) => ({
  system: SYSTEM,
  user: `Request: ${query}\nLanguage of title and why: ${queryLang(query)}\nCurrent tiles: ${tileNames.length ? tileNames.join(', ') : 'none'}`,
  schema: PLAN_SCHEMA,
});

/** null — not understood after the retry (the caller sends `chat.send` "didn't get that, please rephrase"). */
export async function plan(llm: LlmProvider, query: string, tileNames: string[] = []): Promise<Plan | null> {
  const req = planRequest(query, tileNames);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      let text = '';
      for await (const c of llm.stream(req)) text += c;
      const r = parsePlan(JSON.parse(text));
      if (r.ok) return r.msg;
    } catch {
      // retry
    }
  }
  return null;
}

/** Warm-up at start: TCP/TLS and the API-side structured-output schema compilation — the first live request does not pay for a cold start (kqg.33). Errors are swallowed. */
export async function warmPlanner(llm: LlmProvider): Promise<void> {
  try {
    const it = llm.stream({ ...planRequest('warm-up'), maxTokens: 1 })[Symbol.asyncIterator]();
    try {
      await it.next();
    } finally {
      await it.return?.(); // close the stream, do not wait for the end of the answer
    }
  } catch {
    // warm-up is best effort
  }
}
