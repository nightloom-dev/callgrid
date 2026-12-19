// Серверный вход: связывание модулей (M0 — пока только server).
import { run } from './modules/server/cli.ts';

await run(process.argv.slice(2));
