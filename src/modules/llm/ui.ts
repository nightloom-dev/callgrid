// UI-генерация (SPEC §5.6): стрим программы OpenUI Lang чанками для runtime-хоста.
// Системный промпт (generateSystemPrompt + правила + примеры) собирает openui и передаёт сюда (INV-6).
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
  /** edit mode: текущая программа; тогда модель отвечает патчем */
  current?: string;
}

/** Язык видимых текстов — по запросу, явно: правило «на языке запроса» среди русского промпта модель игнорирует. */
export const queryLang = (query: string): string => (/[а-яё]/i.test(query) ? 'Russian' : 'English');

export const uiPrompt = ({ query, plan, offered, current }: UiRequest): string =>
  [
    `Запрос: ${query}`,
    `Language of ALL visible tile text (titles, labels, pros/cons, verdict): ${queryLang(query)}. Product names as is.`,
    `Домен: ${plan.domain}; заголовок: ${plan.title}`,
    `items: ${JSON.stringify(plan.items ?? [])}`,
    'Способности (Query только по ним, args как указано):',
    ...offered.map((o) => `- ${o.capability} ${JSON.stringify(o.args)} [${o.status === 'admitted' ? 'впущена' : 'ожидает'}]`),
    ...(current ? ['Текущая программа (верни патч):', current] : []),
  ].join('\n');

/** Чанки программы как приходят от модели; хост парсит их стримом. */
export function generateUi(llm: LlmProvider, req: UiRequest, maxTokens = 2500): AsyncIterable<string> {
  // LLM_MODEL_UI — запасной план R-17 (Sonnet); не задан → provider берёт FAST
  return llm.stream({ system: req.system, user: uiPrompt(req), maxTokens, model: process.env.LLM_MODEL_UI });
}
