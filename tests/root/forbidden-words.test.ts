import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { PAGE } from '../../src/modules/launcher/page.ts';

// AC-3: text for people has none of these words. The @ToAssistant identifier is exempt.
const FORBIDDEN = /assistant|copilot|meeting/i;
const hits = (text: string) => text.replaceAll('@ToAssistant', '').match(new RegExp(FORBIDDEN, 'gi')) ?? [];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

it('detector: catches the words, skips @ToAssistant', () => {
  expect(hits('Meeting Assistant and copilot')).toHaveLength(3);
  expect(hits('reaction → @ToAssistant')).toEqual([]);
});

it('README: no forbidden words (except "Jitsi Meet")', () => {
  expect(hits(readFileSync('README.md', 'utf8'))).toEqual([]);
});

it('launcher page has no forbidden words', () => {
  expect(hits(PAGE)).toEqual([]);
});

// llm is not scanned (the SDK role 'assistant'); operator and tile code is scanned in full: any word there ends up in the UI.
it.each(['src/modules/tiles', 'src/modules/brain', 'src/modules/engine'])('%s has no forbidden words', (dir) => {
  const bad = files(dir).filter((f) => hits(readFileSync(f, 'utf8')).length);
  expect(bad).toEqual([]);
});
