// Monid: маппинг need.args → вход по схеме inspect и извлечение сырого output → строки способности (SPEC §5.3, §5.5).
import type { Capability } from '../../contracts/index.ts';
import type { LlmProvider } from './provider.ts';
import { queryLang } from './ui.ts';

const MAX_OUTPUT = 12 * 1024;

const str = { type: 'string' };
const num = { type: 'number' };
// поля строк — SPEC §5.5; `evidence` обязательна там, где она есть в схеме (R-28)
const ROW: Record<Capability, Record<string, object>> = {
  prices: { item: str, price: num, currency: str, store: str, evidence: str },
  opinions: { item: str, sentiment: { type: 'number', description: 'шкала 0..10 (0 — ругают, 10 — хвалят)' }, mentions: num, topComplaint: str, evidence: str },
  weather: { day: str, tMax: num, tMin: num, summary: str, evidence: str },
  places: { name: str, kind: str, lat: num, lng: num, rating: num, price: num, evidence: str },
  search: { title: str, snippet: str, url: str },
};

export type Row = Record<string, string | number>;

const rowsSchema = (cap: Capability) => ({
  type: 'object',
  additionalProperties: false,
  required: ['rows'],
  properties: {
    rows: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: Object.keys(ROW[cap]), properties: ROW[cap] },
    },
  },
});

async function collect(llm: LlmProvider, req: Parameters<LlmProvider['stream']>[0]): Promise<unknown> {
  let text = '';
  for await (const c of llm.stream(req)) text += c;
  // ponytail: допущение — без strict structured output (схемы inspect с anyOf/pattern его не проходят): Haiku пишет прозу и ```json-ограждение,
  // берём объект от первой '{' до последней '}'
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
}

/** Маппинг args способности на входную схему инструмента: `{body?, queryParams?, pathParams?}`; null — не вышло. */
export async function mapArgs(llm: LlmProvider, args: object, inputSchema: object): Promise<Record<string, object> | null> {
  try {
    const out = await collect(llm, {
      system:
        'Сопоставь аргументы запроса с входной схемой инструмента. Верни JSON {"body":{…},"queryParams":{…}} только с полями схемы. Строковые поля поиска (query, q, keyword, search и т. п.) заполняй из аргументов: названия товаров, запрос, место. Названия мест и городов в полях ввода (place, city, location, near, q и т. п.) пиши по-английски латиницей (Lisbon, не «Лиссабон»). Не копируй плейсхолдеры вида <…> и не оставляй обязательные поля пустыми; чего нет в аргументах — не выдумывай.',
      user: `Аргументы: ${JSON.stringify(args)}\nСхема входа: ${JSON.stringify(inputSchema)}`,
    });
    if (out === null || typeof out !== 'object' || Array.isArray(out)) return null;
    const res = out as Record<string, Record<string, unknown>>;
    withGeoDefaults(res, inputSchema);
    return requiredFilled(res, inputSchema) ? res : null;
  } catch {
    return null;
  }
}

// цены в USD: гео-поля схемы (Litescrape gl/hl) иначе берутся по IP провайдера; детерминированно, LLM не доверяем
const GEO = { gl: 'us', hl: 'en' };
function withGeoDefaults(out: Record<string, Record<string, unknown>>, inputSchema: object): void {
  for (const [part, sch] of Object.entries(inputSchema as Record<string, { properties?: object }>)) {
    for (const [k, v] of Object.entries(GEO)) {
      if (!sch?.properties || !(k in sch.properties)) continue;
      const vals = out[part] && typeof out[part] === 'object' ? out[part] : (out[part] = {});
      if (empty(vals[k])) vals[k] = v;
    }
  }
}

const PLACEHOLDER = /<[^<>]*>/;
const empty = (v: unknown) => v == null || (typeof v === 'string' && (!v.trim() || PLACEHOLDER.test(v))) || (Array.isArray(v) && !v.length);

/** Каждое `required` поле частей схемы (body/queryParams/pathParams) задано, не пусто и не плейсхолдер `<…>`. */
function requiredFilled(out: Record<string, unknown>, inputSchema: object): boolean {
  for (const [part, sch] of Object.entries(inputSchema as Record<string, { required?: unknown }>)) {
    if (!Array.isArray(sch?.required) || !sch.required.length) continue;
    const vals = out[part] as Record<string, unknown> | undefined;
    if (!vals || typeof vals !== 'object') return false;
    if (sch.required.some((f) => empty(vals[f as string]))) return false;
  }
  return true;
}

/** Сырой output → строки способности; `args.items` — канонические имена: `item` строки ровно одно из них; `args.kinds` (places) — то же для `kind`; прочие строки отбрасываются. Строки без непустого `evidence` отбрасываются (R-28); [] → вызывающий ставит `empty`; сбой LLM/мусор — исключение (failover). */
export async function extractRows(llm: LlmProvider, cap: Capability, output: unknown, args?: object, query?: string): Promise<Row[]> {
  const list = (args as { items?: unknown } | undefined)?.items;
  const items = 'item' in ROW[cap] && Array.isArray(list) && list.length ? (list as string[]) : null;
  const kl = (args as { kinds?: unknown } | undefined)?.kinds;
  const kinds = cap === 'places' && Array.isArray(kl) && kl.length ? (kl as string[]) : null;
  const raw = (typeof output === 'string' ? output : JSON.stringify(output) ?? '').slice(0, MAX_OUTPUT);
  if (!raw) return [];
  // сбой LLM или невалидный JSON бросает: lobby ставит failed и идёт на failover; [] — только «данных нет»
  const out = (await collect(llm, {
    system:
      'Извлеки из ответа инструмента строки способности по схеме. Только то, что есть в тексте; evidence — короткая цитата-источник строки. Нет данных — пустой rows.',
    user: `Способность: ${cap}\n${items ? `Поле item — ровно одно из: ${JSON.stringify(items)}; строки про другие товары не включай.\n` : ''}${kinds ? `Поле kind — ровно одно из: ${JSON.stringify(kinds)}; строки, не подходящие ни под один вид, не включай.\n` : ''}${query ? `Language of text fields (evidence, topComplaint, etc.): ${queryLang(query)}.\n` : ''}Ответ:\n${raw}`,
    schema: rowsSchema(cap),
  })) as { rows?: Row[] };
  let rows = Array.isArray(out.rows) ? out.rows : [];
  if ('evidence' in ROW[cap]) rows = rows.filter((r) => typeof r.evidence === 'string' && r.evidence.trim());
  if (cap === 'prices') rows = rows.filter((r) => r.currency == null || ['usd', '$'].includes(String(r.currency).trim().toLowerCase()));
  if (items) rows = rows.filter((r) => items.includes(r.item as string));
  if (kinds) rows = rows.filter((r) => kinds.includes(r.kind as string));
  if (cap === 'opinions') rows = rows.map((r) => (typeof r.sentiment === 'number' ? { ...r, sentiment: Math.min(10, Math.max(0, r.sentiment)) } : r));
  return rows;
}
