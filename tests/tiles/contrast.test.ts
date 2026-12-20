import { describe, expect, it } from 'vitest';
import { STATE_COLOR } from '../../src/modules/tiles/tool.ts';
import { C } from '../../src/modules/tiles/tokens.ts';

const lum = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: string, b: string): number => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

describe('AC-18 contrast of text colours against the background', () => {
  it.each(['text', 'leader', 'neutral', 'outsiderText'] as const)('%s ≥ 7:1', (k) => {
    expect(ratio(C[k], C.bg)).toBeGreaterThanOrEqual(7);
  });
  it.each(Object.entries(STATE_COLOR))('STATE_COLOR %s ≥ 7:1', (_state, fill) => {
    expect(ratio(fill, C.bg)).toBeGreaterThanOrEqual(7);
  });
  it('#FF5370 is not fit for text (6.1:1) — hence a separate outsiderText', () => {
    expect(ratio(C.outsider, C.bg)).toBeLessThan(7);
  });
});
