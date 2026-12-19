// Запуск сервера: `npm run dev -- --replay scenario-a`. Вызывается из src/main.ts.
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { parseReplay, startServer } from './server.ts';
import type { Hub, ServerOpts } from './server.ts';

/** `brain` получает хаб и возвращает auth/onEvent/audio (связывание — в src/main.ts). */
export async function run(argv: string[], brain?: (hub: () => Hub) => Pick<ServerOpts, 'auth' | 'onEvent' | 'onConnect' | 'audio' | 'handle'> & { onStart?(hub: Hub): void }): Promise<void> {
  const { values } = parseArgs({ args: argv, strict: false, options: { replay: { type: 'string' } } });
  if (values.replay && process.env.NODE_ENV === 'production') throw new Error('--replay запрещён в проде');
  const port = Number(process.env.PORT || 3000);
  const journalPath = process.env.JOURNAL_PATH ?? 'logs/events.jsonl';
  mkdirSync(dirname(journalPath), { recursive: true });
  const replay = values.replay
    ? parseReplay(readFileSync(new URL(`../../contracts/fixtures/${values.replay}.jsonl`, import.meta.url), 'utf8'))
    : undefined;
  const wired = brain?.(() => hub);
  const hub: Hub = await startServer({
    ...wired,
    port, staticDir: 'dist', assetsDir: 'assets', replay,
    journal: (line) => appendFileSync(journalPath, `${line}\n`),
  });
  console.log(`server :${hub.port}${replay ? ` replay=${values.replay}` : ''}`);
  wired?.onStart?.(hub);
}

