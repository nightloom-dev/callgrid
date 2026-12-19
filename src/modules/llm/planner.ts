// Planner (SPEC §5.2): один вызов LLM_MODEL_FAST со structured output; невалидный ответ → один повтор.
import type { LlmProvider } from './provider.ts';

export const CAPABILITIES = ['prices', 'opinions', 'weather', 'places', 'search'] as const;
export type Capability = (typeof CAPABILITIES)[number];

export interface Plan {
  mode: 'new' | 'patch';
  domain: 'compare' | 'plan' | 'other';
  title: string;
  needs: { capability: Capability; args: object; discover: string; why: string }[];
  items?: string[];
}

export const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['mode', 'domain', 'title', 'needs'],
  properties: {
    mode: { enum: ['new', 'patch'] },
    domain: { enum: ['compare', 'plan', 'other'] },
    title: { type: 'string' },
    needs: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['capability', 'args', 'discover', 'why'],
        properties: {
          capability: { enum: [...CAPABILITIES] },
          args: {
            type: 'object',
            additionalProperties: false,
            properties: { items: { type: 'array', items: { type: 'string' } }, city: { type: 'string' }, source: { type: 'string' }, query: { type: 'string' } },
          },
          discover: { type: 'string' },
          why: { type: 'string' },
        },
      },
    },
    items: { type: 'array', items: { type: 'string' } },
  },
};

const DESCRIPTIONS: Record<Capability, string> = {
  prices: 'цены товаров по items (магазины, маркетплейсы)',
  opinions: 'отзывы и жалобы (reddit, форумы) по items; args.source',
  weather: 'погода в городе/на даты',
  places: 'места и достопримечательности города; args.city',
  search: 'общий веб-поиск по запросу',
};

const SYSTEM = `Ты планировщик голосового ассистента. По запросу пользователя верни JSON плана.
mode: "new" — новая программа, "patch" — правка текущей (по именам плиток). domain: compare (сравнение товаров),
plan (поездка/планирование), other (не понял/не по теме; needs пустой). title — короткий заголовок.
needs — ≤ 4 способности, нужные для ответа; discover — английская фраза для поиска инструмента в каталоге
(например "reddit search posts comments"); why — зачем, одной фразой. items — канонические названия сущностей запроса.
Способности:
${CAPABILITIES.map((c) => `- ${c}: ${DESCRIPTIONS[c]}`).join('\n')}`;

function validate(p: unknown): Plan {
  const o = p as Plan;
  const ok =
    ['new', 'patch'].includes(o?.mode) && ['compare', 'plan', 'other'].includes(o.domain) &&
    typeof o.title === 'string' && Array.isArray(o.needs) && o.needs.length <= 4 &&
    o.needs.every((n) => CAPABILITIES.includes(n.capability) && typeof n.args === 'object' && n.args !== null &&
      typeof n.discover === 'string' && typeof n.why === 'string') &&
    (o.items === undefined || (Array.isArray(o.items) && o.items.every((s) => typeof s === 'string')));
  if (!ok) throw new Error('plan: invalid shape');
  return o;
}

export const planRequest = (query: string, tileNames: string[] = []) => ({
  system: SYSTEM,
  user: `Запрос: ${query}\nТекущие плитки: ${tileNames.length ? tileNames.join(', ') : 'нет'}`,
  schema: PLAN_SCHEMA,
});

/** null — не понял после повтора (вызывающий шлёт `chat.send` «не понял, переформулируйте»). */
export async function plan(llm: LlmProvider, query: string, tileNames: string[] = []): Promise<Plan | null> {
  const req = planRequest(query, tileNames);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      let text = '';
      for await (const c of llm.stream(req)) text += c;
      return validate(JSON.parse(text));
    } catch {
      // повтор
    }
  }
  return null;
}
