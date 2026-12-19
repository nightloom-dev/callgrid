// Порты между модулями (SPEC §4.3); связывание — в src/main.ts. Clock/Ids не заводим (YAGNI).
import type { TileKind, TileSpec } from './tiles.ts';

/** launcher: короткоживущий JWT Jitsi на одну комнату (HS256, для JaaS — RS256). */
export interface JitsiAuth {
  mint(room: string, role: 'human' | 'operator' | 'view' | 'tool', name: string): string;
}

/** launcher: движок на сессию — Playwright или `manual` (печатает URL). */
export interface EngineHost {
  spawn(sessionId: string, engineUrl: string): Promise<void>;
  kill(sessionId: string): Promise<void>;
  capacity(): number;
}

export interface SessionMeta {
  ip: string; // для логов и лимитов launcher
}

export interface SessionHandle {
  id: string;
  room: string;           // `cg-<6 символов>`
  engineToken: string;    // для `engine.html?session=…&token=…` и WS /ws
  ready: Promise<void>;   // резолвится на `engine.ready`; launcher ждёт ≤ 6 с
}

/** server/brain: launcher зовёт `create` на `POST /api/sessions`. */
export interface Sessions {
  create(meta: SessionMeta): SessionHandle;
  get(id: string): SessionHandle | undefined;
  end(id: string, reason: string): void;
}

/** tiles → engine: рисует кадр плитки на canvas 640×360. `true`/void — анимация идёт, нужен следующий тик;
 *  `false` — кадр статичный, движок перерисует плитку только по новому tile.upsert (ADR-0006). */
export interface TileRenderer<K extends TileKind = TileKind> {
  draw(ctx: CanvasRenderingContext2D, spec: TileSpec<K>, now: number): boolean | void;
}

export type TileRendererMap = { [K in TileKind]: TileRenderer<K> };
