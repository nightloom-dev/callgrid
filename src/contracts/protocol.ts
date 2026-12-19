// Протокол WS движок ↔ сервер (SPEC §4.2): одно соединение на сессию, JSON, дискриминатор — поле `t`,
// у каждого сообщения `ts` (мс, Date.now()). Парсеры — проверка на границе доверия, без зависимостей:
// `t`, `ts` и обязательные поля с типами (включая props плиток по виду); лишние поля пропускаются.
import type { TileKind, TileSpec, ToolState } from './tiles.ts';

type Msg<T extends string, F = unknown> = { t: T; ts: number } & F;
/** Плитка по ключу или инструмент по toolId — хотя бы одно из двух. */
type Target = { key: string; toolId?: string } | { key?: string; toolId: string };

export type BrainToBody =
  | Msg<'session.init', {
    jitsi: { domain: string; room: string; libUrl: string };
    tokens: { operator: string; view: string; tool: string }; // JWT
    limits: { fps: number; width: number; height: number };
  }>
  | Msg<'tile.upsert', { tile: TileSpec }>
  | Msg<'tile.remove', { key: string; reason: 'program' | 'kicked' | 'session'; farewell?: string }>
  | Msg<'tool.knock', { toolId: string; capability: string; displayName: string; priceUsd: number; p50Ms: number }>
  | Msg<'tool.status', { toolId: string; state: ToolState; costUsd?: number; rows?: number; ms?: number; badge?: string }>
  | Msg<'tool.bind', { toolId: string; key: string }>
  | Msg<'tool.leave', { toolId: string; badge: string }>
  | Msg<'speak', { key: string; audioUrl: string; text: string; durationMs: number }>
  | Msg<'speak.stop', { key: string }>
  | Msg<'poll.open', { pollKey: string; question: string; options: string[] }>
  | Msg<'poll.close', { pollKey: string }>
  | Msg<'chat.send', { text: string }>
  | Msg<'session.end', { reason: string }>;

export type BodyToBrain =
  | Msg<'engine.ready', { sessionId: string }>
  | Msg<'human.joined' | 'human.left', { participantId: string; name: string; moderator: boolean }>
  | Msg<'bot.joined' | 'bot.left', Target & { participantId: string }>
  | Msg<'lobby.admitted' | 'lobby.denied', { toolId: string; by?: string }>
  | Msg<'tile.muted', Target & { muted: boolean; by: string }>
  | Msg<'tile.kicked', Target & { by: string }>
  | Msg<'poll.answered', { pollKey: string; option: string; by: string }>
  | Msg<'chat.received', { text: string; from: string; toKey?: string }>
  | Msg<'reaction', { emoji: string; from: string }>
  | Msg<'utterance', { audioId: string }>
  | Msg<'metrics', { fps: number; cpu?: number; frameMs?: number; lastEventToFrameMs?: number }>; // cpu — %

export type Parsed<M> = { ok: true; msg: M } | { ok: false; error: string };

type Check = (v: unknown) => boolean;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str: Check = (v) => typeof v === 'string';
const num: Check = (v) => typeof v === 'number' && Number.isFinite(v);
const bool: Check = (v) => typeof v === 'boolean';
const opt = (c: Check): Check => (v) => v === undefined || c(v);
const list = (c: Check): Check => (v) => Array.isArray(v) && v.every(c);
const oneOf = (set: Record<string, 1>): Check => (v) => typeof v === 'string' && Object.hasOwn(set, v);
const obj = (fields: Record<string, Check>): Check => (v) =>
  isObj(v) && Object.entries(fields).every(([k, c]) => c(v[k]));
const strs = list(str);
const nums = list(num);
const toolStates: Record<ToolState, 1> = { knocking: 1, denied: 1, running: 1, done: 1, empty: 1, failed: 1, stopped: 1, blocked: 1 };
const toolState = oneOf(toolStates);

const tileProps: Record<TileKind, Check> = {
  BarChart: obj({ title: str, labels: strs, values: nums, unit: opt(str), highlight: opt(str) }),
  LineChart: obj({ title: str, labels: strs, values: nums, unit: opt(str), delta: opt(str) }),
  Donut: obj({ title: str, labels: strs, values: nums, center: opt(str) }),
  Radar: obj({ title: str, axes: strs, series: list(obj({ name: str, values: nums })) }),
  ComparisonCard: obj({ id: str, name: str, price: opt(num), currency: opt(str), score: opt(num),
    pros: strs, cons: strs, image: opt(str), badge: opt(str) }),
  MapView: obj({ title: str, pins: list(obj({ name: str, lat: num, lng: num, tag: opt(str) })), route: opt(bool) }),
  Itinerary: obj({ title: str, steps: list(obj({ time: str, title: str, detail: opt(str) })) }),
  FilterToggle: obj({ label: str, on: bool, source: opt(str), speech: opt(str), speaking: opt(bool) }),
  VerdictBanner: obj({ headline: str, value: str, caption: opt(str) }),
  MonidSwitchboard: obj({ mode: oneOf({ paid: 1, '$0-only': 1 }), capUsd: num, spentUsd: num,
    rows: list(obj({ tool: str, capability: str, state: toolState, priceUsd: num, costUsd: opt(num), ms: opt(num) })),
    ticker: strs, llmTokensLastAction: num, status: str }),
  Tool: obj({ name: str, capability: str, priceUsd: num, p50Ms: opt(num), state: toolState, badge: opt(str) }),
};

const tileHead = obj({ key: str, partial: bool, order: num,
  displayName: (v) => typeof v === 'string' && v.length <= 40,
  role: oneOf({ operator: 1, view: 1, tool: 1 } satisfies Record<TileSpec['role'], 1>) });
const tile: Check = (v) => isObj(v) && tileHead(v) && typeof v.kind === 'string' && Object.hasOwn(tileProps, v.kind)
  && tileProps[v.kind as TileKind](v.props);

type Table<M extends { t: string }> = Record<M['t'], Record<string, Check>>;

const brainToBody: Table<BrainToBody> = {
  'session.init': { jitsi: obj({ domain: str, room: str, libUrl: str }), tokens: obj({ operator: str, view: str, tool: str }),
    limits: obj({ fps: num, width: num, height: num }) },
  'tile.upsert': { tile },
  'tile.remove': { key: str, reason: oneOf({ program: 1, kicked: 1, session: 1 }), farewell: opt(str) },
  'tool.knock': { toolId: str, capability: str, displayName: str, priceUsd: num, p50Ms: num },
  'tool.status': { toolId: str, state: toolState, costUsd: opt(num), rows: opt(num), ms: opt(num), badge: opt(str) },
  'tool.bind': { toolId: str, key: str },
  'tool.leave': { toolId: str, badge: str },
  speak: { key: str, audioUrl: str, text: str, durationMs: num },
  'speak.stop': { key: str },
  'poll.open': { pollKey: str, question: str, options: strs },
  'poll.close': { pollKey: str },
  'chat.send': { text: str },
  'session.end': { reason: str },
};

const target = { key: opt(str), toolId: opt(str) };
const human = { participantId: str, name: str, moderator: bool };
const bot = { ...target, participantId: str };
const lobby = { toolId: str, by: opt(str) };

const bodyToBrain: Table<BodyToBrain> = {
  'engine.ready': { sessionId: str },
  'human.joined': human,
  'human.left': human,
  'bot.joined': bot,
  'bot.left': bot,
  'lobby.admitted': lobby,
  'lobby.denied': lobby,
  'tile.muted': { ...target, muted: bool, by: str },
  'tile.kicked': { ...target, by: str },
  'poll.answered': { pollKey: str, option: str, by: str },
  'chat.received': { text: str, from: str, toKey: opt(str) },
  reaction: { emoji: str, from: str },
  utterance: { audioId: str },
  metrics: { fps: num, cpu: opt(num), frameMs: opt(num), lastEventToFrameMs: opt(num) },
};

const targeted = new Set(['bot.joined', 'bot.left', 'tile.muted', 'tile.kicked']);

function parse<M>(table: Record<string, Record<string, Check>>, raw: unknown): Parsed<M> {
  let v = raw;
  if (typeof raw === 'string') {
    try { v = JSON.parse(raw); } catch { return { ok: false, error: 'not JSON' }; }
  }
  if (!isObj(v)) return { ok: false, error: 'not an object' };
  const t = typeof v.t === 'string' ? v.t : '';
  const fields = Object.hasOwn(table, t) ? table[t] : undefined;
  if (!fields) return { ok: false, error: `unknown t: ${String(v.t)}` };
  if (!num(v.ts)) return { ok: false, error: `${t}: bad ts` };
  for (const [k, check] of Object.entries(fields)) if (!check(v[k])) return { ok: false, error: `${t}: bad ${k}` };
  if (targeted.has(t) && !str(v.key) && !str(v.toolId)) return { ok: false, error: `${t}: needs key or toolId` };
  return { ok: true, msg: v as M };
}

/** Сообщение сервера движку: JSON-строка или уже разобранный объект. */
export const parseBrainToBody = (raw: unknown): Parsed<BrainToBody> => parse(brainToBody, raw);
/** Событие движка серверу: JSON-строка или уже разобранный объект. */
export const parseBodyToBrain = (raw: unknown): Parsed<BodyToBrain> => parse(bodyToBrain, raw);
