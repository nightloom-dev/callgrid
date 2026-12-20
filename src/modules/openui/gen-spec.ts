// Generates spec/openui-library.json: node src/modules/openui/gen-spec.ts (LibrarySpec + prompt).
import { writeFileSync } from 'node:fs';
import { library } from './library.ts';
import { buildSystemPrompt } from './prompt.ts';

export const specJson = (): string => JSON.stringify({ library: library.toSpec(), prompt: buildSystemPrompt() }, null, 2) + '\n';

if (process.argv[1]?.endsWith('gen-spec.ts')) writeFileSync(new URL('../../../spec/openui-library.json', import.meta.url), specJson());
