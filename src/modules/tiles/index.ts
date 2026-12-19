// Рендереры плиток (SPEC §6.3/§7): зависят только от TileSpec и порта TileRenderer.
import type { TileRenderer, TileRendererMap } from '../../contracts/ports.ts';
import { barBody } from './bar.ts';
import { cardBody, fitCardWords } from './card.ts';
import { donutBody, lineBody } from './charts.ts';
import { drawFrame } from './frame.ts';
import { itineraryBody } from './itinerary.ts';
import { mapBody } from './map.ts';
import { switchboardBody } from './switchboard.ts';
import { toolBody } from './tool.ts';
import { toggleBody } from './toggle.ts';
import { verdictBody } from './verdict.ts';
import { radarBody } from './radar.ts';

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

const mapView: TileRenderer<'MapView'> = {
  draw: (ctx, s, now) => drawFrame(ctx, s, now, s.props.title, '', (c, b, n) => mapBody(c, b, n, s.props, s.key)),
};
const itinerary: TileRenderer<'Itinerary'> = {
  draw: (ctx, s, now) => drawFrame(ctx, s, now, s.props.title, '', (c, b, n) => itineraryBody(c, b, n, s.props, s.key)),
};

const filterToggle: TileRenderer<'FilterToggle'> = {
  draw: (ctx, s, now) => drawFrame(ctx, s, now, s.props.label, s.props.speech ?? '', (c, b, n) => toggleBody(c, b, n, s.props, s.key)),
};
const verdict: TileRenderer<'VerdictBanner'> = {
  draw: (ctx, s, now) => drawFrame(ctx, s, now, s.props.headline, '', (c, b) => verdictBody(c, b, s.props)),
};
const radar: TileRenderer<'Radar'> = {
  draw: (ctx, s, now) => drawFrame(ctx, s, now, s.props.title, '', (c, b, n) => radarBody(c, b, n, s.props, s.key)),
};

const line: TileRenderer<'LineChart'> = {
  draw: (ctx, s, now) => drawFrame(ctx, s, now, s.props.title, '', (c, b, n) => lineBody(c, b, n, s.props, s.key)),
};
const donut: TileRenderer<'Donut'> = {
  draw: (ctx, s, now) => drawFrame(ctx, s, now, s.props.title, '', (c, b, n) => donutBody(c, b, n, s.props, s.key)),
};

/** Остальные виды — задачи U11+. */
export const tileRenderers = { Tool: tool, MonidSwitchboard: switchboard, BarChart: bar, ComparisonCard: card, FilterToggle: filterToggle, VerdictBanner: verdict, Radar: radar, MapView: mapView, Itinerary: itinerary, LineChart: line, Donut: donut } satisfies Partial<TileRendererMap>;
