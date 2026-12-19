// Проверки формы для парсеров контракта (protocol.ts, planner.ts); наружу через index.ts не экспортируются.
export type Check = (v: unknown) => boolean;
export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const str: Check = (v) => typeof v === 'string';
export const num: Check = (v) => typeof v === 'number' && Number.isFinite(v);
export const bool: Check = (v) => typeof v === 'boolean';
export const opt = (c: Check): Check => (v) => v === undefined || c(v);
export const list = (c: Check): Check => (v) => Array.isArray(v) && v.every(c);
export const oneOf = (set: Record<string, 1>): Check => (v) => typeof v === 'string' && Object.hasOwn(set, v);
export const obj = (fields: Record<string, Check>): Check => (v) =>
  isObj(v) && Object.entries(fields).every(([k, c]) => c(v[k]));
export const strs = list(str);
export const nums = list(num);
