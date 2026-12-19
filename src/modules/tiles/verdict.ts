import type { TileProps } from '../../contracts/tiles.ts';
import { C, MIN_PX } from './tokens.ts';
import type { Box } from './frame.ts';
import { fitText } from './frame.ts';

/** VerdictBanner: a giant number; the winner title goes in the frame header. */
export function verdictBody(ctx: CanvasRenderingContext2D, b: Box, p: TileProps['VerdictBanner']): void {
  fitText(ctx, p.value, b.x + b.w / 2, b.y + 140, b.w, 120, 700, C.leader, 'center');
  if (p.caption) fitText(ctx, p.caption, b.x + b.w / 2, b.y + 200, b.w, MIN_PX, 400, C.text, 'center');
}
