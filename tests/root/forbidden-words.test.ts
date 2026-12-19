import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { PAGE } from '../../src/modules/launcher/page.ts';

// AC-3: в тексте для людей нет этих слов. Идентификатор @ToAssistant — вне запрета.
const FORBIDDEN = /assistant|copilot|meeting/i;
const hits = (text: string) => text.replaceAll('@ToAssistant', '').match(new RegExp(FORBIDDEN, 'gi')) ?? [];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

it('детектор: ловит слова, пропускает @ToAssistant', () => {
  expect(hits('Meeting Assistant и copilot')).toHaveLength(3);
  expect(hits('реакция → @ToAssistant')).toEqual([]);
});

it('README: без запрещённых слов (кроме «Jitsi Meet»)', () => {
  expect(hits(readFileSync('README.md', 'utf8'))).toEqual([]);
});

it('страница лаунчера без запрещённых слов', () => {
  expect(hits(PAGE)).toEqual([]);
});

// llm (роль 'assistant' в SDK) не сканируем; код оператора и плиток — целиком: любое слово там попадёт в UI.
it.each(['src/modules/tiles', 'src/modules/brain', 'src/modules/engine'])('%s без запрещённых слов', (dir) => {
  const bad = files(dir).filter((f) => hits(readFileSync(f, 'utf8')).length);
  expect(bad).toEqual([]);
});
