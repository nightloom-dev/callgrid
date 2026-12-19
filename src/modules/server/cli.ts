// Запуск сервера: `npm run dev -- --replay scenario-a`. Вызывается из src/main.ts.
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { parseReplay, startServer } from './server.ts';

export async function run(argv: string[]): Promise<void> {
  const { values } = parseArgs({ args: argv, options: { replay: { type: 'string' } } });
  const port = Number(process.env.PORT || 3000);
  const journalPath = process.env.JOURNAL_PATH ?? 'logs/events.jsonl';
  mkdirSync(dirname(journalPath), { recursive: true });
  const replay = values.replay
    ? parseReplay(readFileSync(new URL(`../../contracts/fixtures/${values.replay}.jsonl`, import.meta.url), 'utf8'))
    : undefined;
  const hub = await startServer({
    port, staticDir: 'dist', replay,
    journal: (line) => appendFileSync(journalPath, `${line}\n`),
  });
  console.log(`server :${hub.port}${replay ? ` replay=${values.replay}` : ''}`);
}

