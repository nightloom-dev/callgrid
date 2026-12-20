// Monid: maps need.args → input per the inspect schema, and extracts raw output → capability rows (SPEC §5.3, §5.5).
import type { Capability } from '../../contracts/index.ts';
import type { LlmProvider } from './provider.ts';
import { queryLang } from './ui.ts';

const MAX_OUTPUT = 12 * 1024;

const str = { type: 'string' };
const num = { type: 'number' };
// row fields — SPEC §5.5; `evidence` is required wherever the schema has it (R-28)
const ROW: Record<Capability, Record<string, object>> = {
  prices: { item: str, price: num, currency: str, store: str, evidence: str },
  opinions: { item: str, sentiment: { type: 'number', description: 'scale 0..10 (0 — panned, 10 — praised)' }, mentions: num, topComplaint: str, evidence: str },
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
  // ponytail: assumption — no strict structured output (inspect schemas with anyOf/pattern fail it): Haiku writes prose and a ```json fence,
  // so we take the object from the first '{' to the last '}'
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
}

/** Maps capability args onto the tool's input schema: `{body?, queryParams?, pathParams?}`; null — failed. */
export async function mapArgs(llm: LlmProvider, args: object, inputSchema: object): Promise<Record<string, object> | null> {
  try {
    const out = await collect(llm, {
      system:
        'Map the request arguments onto the tool input schema. Return JSON {"body":{…},"queryParams":{…}} with schema fields only. Fill string search fields (query, q, keyword, search, etc.) from the arguments: product names, the query, the place. Write place and city names in input fields (place, city, location, near, q, etc.) in English, in Latin script (Lisbon, not «Лиссабон»). Do not copy placeholders like <…> and do not leave required fields empty; do not invent anything missing from the arguments.',
      user: `Arguments: ${JSON.stringify(args)}\nInput schema: ${JSON.stringify(inputSchema)}`,
    });
    if (out === null || typeof out !== 'object' || Array.isArray(out)) return null;
    const res = out as Record<string, Record<string, unknown>>;
    withGeoDefaults(res, inputSchema);
    return requiredFilled(res, inputSchema) ? res : null;
  } catch {
    return null;
  }
}

// prices in USD: otherwise the schema's geo fields (Litescrape gl/hl) follow the provider's IP; deterministic, the LLM is not trusted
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

/** Every `required` field of the schema parts (body/queryParams/pathParams) is set, non-empty and not a `<…>` placeholder. */
function requiredFilled(out: Record<string, unknown>, inputSchema: object): boolean {
  for (const [part, sch] of Object.entries(inputSchema as Record<string, { required?: unknown }>)) {
    if (!Array.isArray(sch?.required) || !sch.required.length) continue;
    const vals = out[part] as Record<string, unknown> | undefined;
    if (!vals || typeof vals !== 'object') return false;
    if (sch.required.some((f) => empty(vals[f as string]))) return false;
  }
  return true;
}

/** Raw output → capability rows; `args.items` are canonical names: a row's `item` is exactly one of them; `args.kinds` (places) — same for `kind`; other rows are dropped. Rows without a non-empty `evidence` are dropped (R-28); [] → the caller sets `empty`; LLM failure/garbage throws (failover). */
export async function extractRows(llm: LlmProvider, cap: Capability, output: unknown, args?: object, query?: string): Promise<Row[]> {
  const list = (args as { items?: unknown } | undefined)?.items;
  const items = 'item' in ROW[cap] && Array.isArray(list) && list.length ? (list as string[]) : null;
  const kl = (args as { kinds?: unknown } | undefined)?.kinds;
  const kinds = cap === 'places' && Array.isArray(kl) && kl.length ? (kl as string[]) : null;
  const raw = (typeof output === 'string' ? output : JSON.stringify(output) ?? '').slice(0, MAX_OUTPUT);
  if (!raw) return [];
  // LLM failure or invalid JSON throws: lobby sets failed and fails over; [] means only "no data"
  const out = (await collect(llm, {
    system:
      'Extract capability rows from the tool response per the schema. Only what is in the text; evidence is a short source quote for the row. No data — empty rows.',
    user: `Capability: ${cap}\n${items ? `Field item is exactly one of: ${JSON.stringify(items)}; do not include rows about other products.\n` : ''}${kinds ? `Field kind is exactly one of: ${JSON.stringify(kinds)}; do not include rows that match none of the kinds.\n` : ''}${query ? `Language of text fields (evidence, topComplaint, etc.): ${queryLang(query)}.\n` : ''}Response:\n${raw}`,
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
