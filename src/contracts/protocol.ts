// Engine ↔ server WS protocol (SPEC §4.2): one connection per session, JSON, discriminator is the `t` field,
// every message has `ts` (ms, Date.now()). The parsers are the trust-boundary check, dependency-free:
// `t`, `ts` and required fields with types (including tile props per kind); extra fields are ignored.
import { bool, type Check, isObj, list, num, nums, obj, oneOf, opt, str, strs } from './check.ts';
import type { TileKind, TileSpec, ToolState } from './tiles.ts';

type Msg<T extends string, F = unknown> = { t: T; ts: number } & F;
/** A tile by key or a tool by toolId — at least one of the two. */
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
  // lobby.denied without by is a technical join failure (failed, failover); with by it is a human Deny (ADR-0004)
  | Msg<'lobby.admitted' | 'lobby.denied', { toolId: string; by?: string }>
  | Msg<'tile.muted', Target & { muted: boolean; by: string }>
  | Msg<'tile.kicked', Target & { by: string }>
  | Msg<'poll.answered', { pollKey: string; option: string; by: string }>
  | Msg<'chat.received', { text: string; from: string; toKey?: string }>
  | Msg<'reaction', { emoji: string; from: string }>
  | Msg<'utterance', { audioId: string }>
  | Msg<'metrics', { fps: number; cpu?: number; frameMs?: number; lastEventToFrameMs?: number }>; // cpu — %

export type Parsed<M> = { ok: true; msg: M } | { ok: false; error: string };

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

/** Server-to-engine message: a JSON string or an already parsed object. */
export const parseBrainToBody = (raw: unknown): Parsed<BrainToBody> => parse(brainToBody, raw);
/** Engine-to-server event: a JSON string or an already parsed object. */
export const parseBodyToBrain = (raw: unknown): Parsed<BodyToBrain> => parse(bodyToBrain, raw);
