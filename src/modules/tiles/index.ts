// Рендереры плиток (SPEC §6.3/§7): зависят только от TileSpec и порта TileRenderer.
import type { TileRenderer, TileRendererMap } from '../../contracts/ports.ts';
import { drawFrame } from './frame.ts';
import { switchboardBody } from './switchboard.ts';
import { toolBody } from './tool.ts';

export { loadFonts } from './tokens.ts';
export { startExit, forget } from './anim.ts';

const tool: TileRenderer<'Tool'> = {
  draw: (ctx, s, now) => drawFrame(ctx, s, now, s.props.name || 'tool', s.props.state, (c, b, n) => toolBody(c, b, n, s.props)),
};
const switchboard: TileRenderer<'MonidSwitchboard'> = {
  draw: (ctx, s, now) => drawFrame(ctx, s, now, 'Monid Switchboard', s.props.status, (c, b, n) => switchboardBody(c, b, n, s.props, s.key)),
};

/** Остальные виды — задачи U7+. */
export const tileRenderers = { Tool: tool, MonidSwitchboard: switchboard } satisfies Partial<TileRendererMap>;
