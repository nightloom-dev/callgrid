// UI generation (SPEC §5.6): streams the OpenUI Lang program in chunks to the runtime host.
// The system prompt (generateSystemPrompt + rules + examples) is built by openui and passed here (INV-6).
import type { Capability, CapabilityArgs, Plan } from '../../contracts/index.ts';
import type { LlmProvider } from './provider.ts';

interface Offered {
  capability: Capability;
  args: CapabilityArgs[Capability];
  status: 'admitted' | 'pending';
}

export interface UiRequest {
  system: string;
  query: string;
  plan: Pick<Plan, 'domain' | 'title' | 'items'>;
  offered: Offered[];
  /** edit mode: the current program; the model then answers with a patch */
  current?: string;
}

/** Language of visible text follows the request, stated explicitly: the model ignored a generic "use the request's language" rule (the prompt used to be in Russian). Cyrillic → Russian, otherwise English. */
export const queryLang = (query: string): string => (/[а-яё]/i.test(query) ? 'Russian' : 'English');

export const uiPrompt = ({ query, plan, offered, current }: UiRequest): string =>
  [
    `Request: ${query}`,
    `Language of ALL visible tile text (titles, labels, pros/cons, verdict): ${queryLang(query)}. Product names as is.`,
    `Domain: ${plan.domain}; title: ${plan.title}`,
    `items: ${JSON.stringify(plan.items ?? [])}`,
    'Capabilities (Query only these, args as given):',
    ...offered.map((o) => `- ${o.capability} ${JSON.stringify(o.args)} [${o.status === 'admitted' ? 'admitted' : 'pending'}]`),
    ...(current ? ['Current program (return a patch):', current] : []),
  ].join('\n');

/** Program chunks as they arrive from the model; the host parses them as a stream. */
export function generateUi(llm: LlmProvider, req: UiRequest, maxTokens = 2500): AsyncIterable<string> {
  // LLM_MODEL_UI — fallback plan R-17 (Sonnet); unset → the provider uses FAST
  return llm.stream({ system: req.system, user: uiPrompt(req), maxTokens, model: process.env.LLM_MODEL_UI });
}
