// Planner (SPEC §5.2): ответ LLM_MODEL_FAST (structured output) → brain: на каждый need — кандидаты Monid (§5.3).
// args — вход способности по §5.5, закрытые объекты (structured outputs требуют additionalProperties: false).
import { type Check, isObj, num, obj, oneOf, opt, str, strs } from './check.ts';
import type { Parsed } from './protocol.ts';

export interface CapabilityArgs {
  prices: { items: string[] };
  opinions: { items: string[]; source: 'reddit' | 'youtube' | 'web' };
  weather: { city: string; days: number };
  places: { city: string; kinds: string[] };
  search: { q: string };
}

export type Capability = keyof CapabilityArgs;

export interface Plan {
  mode: 'new' | 'patch';
  domain: 'compare' | 'plan' | 'other';
  title: string;
  needs: { [C in Capability]: { capability: C; args: CapabilityArgs[C]; discover: string; why: string } }[Capability][]; // ≤ 4
  items?: string[]; // сущности запроса (товары, места) — канонические id для карточек и args
}

const capabilityArgs: Record<Capability, Check> = {
  prices: obj({ items: strs }),
  opinions: obj({ items: strs, source: oneOf({ reddit: 1, youtube: 1, web: 1 }) }),
  weather: obj({ city: str, days: num }),
  places: obj({ city: str, kinds: strs }),
  search: obj({ q: str }),
};

const need: Check = (v) => isObj(v) && typeof v.capability === 'string' && Object.hasOwn(capabilityArgs, v.capability)
  && capabilityArgs[v.capability as Capability](v.args) && str(v.discover) && str(v.why);

const planFields: Record<keyof Plan, Check> = {
  mode: oneOf({ new: 1, patch: 1 }),
  domain: oneOf({ compare: 1, plan: 1, other: 1 }),
  title: str,
  needs: (v) => Array.isArray(v) && v.length <= 4 && v.every(need),
  items: opt(strs),
};

/** Ответ планировщика (уже разобранный JSON); лишние поля пропускаются, как в protocol.ts. */
export function parsePlan(v: unknown): Parsed<Plan> {
  if (!isObj(v)) return { ok: false, error: 'plan: not an object' };
  const bad = Object.entries(planFields).find(([k, c]) => !c(v[k]));
  return bad ? { ok: false, error: `plan: bad ${bad[0]}` } : { ok: true, msg: v as unknown as Plan };
}
