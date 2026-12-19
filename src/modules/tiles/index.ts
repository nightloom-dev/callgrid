// Рендереры плиток (SPEC §6.3/§7): зависят только от TileSpec и порта TileRenderer.
import type { TileRenderer, TileRendererMap } from '../../contracts/ports.ts';
import { barBody } from './bar.ts';
import { cardBody, fitCardWords } from './card.ts';
import { drawFrame } from './frame.ts';
import { switchboardBody } from './switchboard.ts';
import { toolBody } from './tool.ts';

export { loadFonts } from './tokens.ts';
export { startExit, forget } from './anim.ts';

const tool: TileRenderer<'Tool'> = {
  draw: (ctx, s, now) => drawFrame(ctx, s, now, s.props.name || 'tool', '', (c, b, n) => toolBody(c, b, n, s.props)),
};
const switchboard: TileRenderer<'MonidSwitchboard'> = {
  draw: (ctx, s, now) => drawFrame(ctx, s, now, 'Monid Switchboard', s.props.status, (c, b, n) => switchboardBody(c, b, n, s.props, s.key)),
};

const bar: TileRenderer<'BarChart'> = {
  draw: (ctx, s, now) => drawFrame(ctx, s, now, s.props.title, '', (c, b, n) => barBody(c, b, n, s.props, s.key)),
};
const card: TileRenderer<'ComparisonCard'> = {
  draw: (ctx, s, now) => {
    const p = fitCardWords(s.props);
    drawFrame(ctx, s, now, p.name, '', (c, b, n) => cardBody(c, b, n, p, s.key));
  },
};

/** Остальные виды — задачи U7b+. */
export const tileRenderers = { Tool: tool, MonidSwitchboard: switchboard, BarChart: bar, ComparisonCard: card } satisfies Partial<TileRendererMap>;
