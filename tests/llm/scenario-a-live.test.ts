// Живая запись сценария А (SPEC §8.1): настоящая Anthropic-LLM + --fake-monid на локальном Jitsi, кадры brain→body.
// Каждый кадр обязан проходить parseBrainToBody (контракт), см. callgrid-kqg.32.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBrainToBody } from '../../src/contracts/index.ts';

const frames = readFileSync('fixtures/llm/scenario-a.live.jsonl', 'utf8').split('\n').filter(Boolean)
  .map((l) => JSON.parse(l) as { at: number; msg: unknown });

describe('сценарий А, живая запись', () => {
  it('каждый кадр проходит parseBrainToBody', () => {
    expect(frames.length).toBeGreaterThan(0);
    for (const f of frames) {
      const p = parseBrainToBody(f.msg);
      expect(p.ok, JSON.stringify(f.msg).slice(0, 200)).toBe(true);
    }
  });

  it('есть стуки, не меньше 3 плиток UI и tool.bind', () => {
    const t = (k: string) => frames.filter((f) => (f.msg as { t: string }).t === k);
    expect(t('tool.knock').length).toBeGreaterThan(0);
    expect(t('tool.bind').length).toBeGreaterThan(0);
    const keys = new Set(t('tile.upsert').map((f) => (f.msg as { tile: { key: string } }).tile.key));
    keys.delete('switchboard');
    expect(keys.size).toBeGreaterThanOrEqual(3);
  });
});
