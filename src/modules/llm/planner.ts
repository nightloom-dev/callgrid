// Planner (SPEC §5.2): один вызов LLM_MODEL_FAST со structured output; невалидный ответ → один повтор.
import { type Capability, type CapabilityArgs, type Plan, parsePlan } from '../../contracts/index.ts';
import type { LlmProvider } from './provider.ts';
import { queryLang } from './ui.ts';

export type { Plan };

const CAPABILITIES = ['prices', 'opinions', 'weather', 'places', 'search'] as const satisfies readonly Capability[];

const str = { type: 'string' };
const strs = { type: 'array', items: str };
// args по способности — входы SPEC §5.5
// ключи args привязаны к CapabilityArgs типом: дрейф контракта не скомпилируется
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
  prices: 'цены товаров; args {items}',
  opinions: 'отзывы и жалобы; args {items, source: reddit|youtube|web}',
  weather: 'погода; args {city, days}',
  places: 'места города; args {city, kinds[] — food, museums, nightlife…}',
  search: 'общий веб-поиск; args {q}',
};

const SYSTEM = `Ты планировщик голосового ассистента. По запросу пользователя верни JSON плана.
mode: "new" — новая программа, "patch" — правка текущей (по именам плиток). domain: compare (сравнение товаров),
plan (поездка/планирование), other (не понял/не по теме; needs пустой). title — заголовок ≤4 слова.
needs — минимум способностей (≤3) для ответа, без дублей; discover — английская фраза ≤4 слова для поиска инструмента в каталоге
(например "reddit search posts comments", цены товаров — "google shopping prices"); в discover без брендов и названий товаров — с ними каталог отдаёт чужие инструменты (биржи, отели); why — зачем, ≤4 слова. title и why — на языке запроса пользователя. items — канонические названия сущностей запроса.
Способности:
${CAPABILITIES.map((c) => `- ${c}: ${DESCRIPTIONS[c]}`).join('\n')}`;

export const planRequest = (query: string, tileNames: string[] = []) => ({
  system: SYSTEM,
  user: `Запрос: ${query}\nLanguage of title and why: ${queryLang(query)}\nТекущие плитки: ${tileNames.length ? tileNames.join(', ') : 'нет'}`,
  schema: PLAN_SCHEMA,
});

/** null — не понял после повтора (вызывающий шлёт `chat.send` «не понял, переформулируйте»). */
export async function plan(llm: LlmProvider, query: string, tileNames: string[] = []): Promise<Plan | null> {
  const req = planRequest(query, tileNames);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      let text = '';
      for await (const c of llm.stream(req)) text += c;
      const r = parsePlan(JSON.parse(text));
      if (r.ok) return r.msg;
    } catch {
      // повтор
    }
  }
  return null;
}

/** Прогрев на старте: TCP/TLS и компиляция схемы structured output на стороне API — первый «живой» запрос не платит за холодный старт (kqg.33). Ошибки глотаем. */
export async function warmPlanner(llm: LlmProvider): Promise<void> {
  try {
    const it = llm.stream({ ...planRequest('прогрев'), maxTokens: 1 })[Symbol.asyncIterator]();
    try {
      await it.next();
    } finally {
      await it.return?.(); // закрыть поток, не ждать конца ответа
    }
  } catch {
    // прогрев — best effort
  }
}
