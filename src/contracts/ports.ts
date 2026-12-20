// Ports between modules (SPEC §4.3); wiring lives in src/main.ts. No Clock/Ids ports (YAGNI).
import type { TileKind, TileSpec } from './tiles.ts';

/** launcher: short-lived Jitsi JWT for one room (HS256, RS256 for JaaS). */
export interface JitsiAuth {
  mint(room: string, role: 'human' | 'operator' | 'view' | 'tool', name: string): string;
}

/** launcher: one engine per session — Playwright or `manual` (prints the URL). */
export interface EngineHost {
  spawn(sessionId: string, engineUrl: string): Promise<void>;
  kill(sessionId: string): Promise<void>;
  capacity(): number;
}

export interface SessionMeta {
  ip: string; // for launcher logs and limits
}

export interface SessionHandle {
  id: string;
  room: string;           // `cg-<6 chars>`
  engineToken: string;    // for `engine.html?session=…&token=…` and WS /ws
  ready: Promise<void>;   // resolves on `engine.ready`; launcher waits ≤ 6 s
}

/** server/brain: launcher calls `create` on `POST /api/sessions`. */
export interface Sessions {
  create(meta: SessionMeta): SessionHandle;
  get(id: string): SessionHandle | undefined;
  end(id: string, reason: string): void;
}

/** tiles → engine: draws a tile frame on a 640×360 canvas. `true`/void: animation is running, the next tick is needed;
 *  `false`: the frame is static, the engine redraws the tile only on a new tile.upsert (ADR-0006). */
export interface TileRenderer<K extends TileKind = TileKind> {
  draw(ctx: CanvasRenderingContext2D, spec: TileSpec<K>, now: number): boolean | void;
}

export type TileRendererMap = { [K in TileKind]: TileRenderer<K> };
