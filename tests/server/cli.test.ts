import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { run } from '../../src/modules/server/cli.ts';

afterEach(() => vi.unstubAllEnvs());

it('refuses --replay in production before listening', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('PORT', '0');
  vi.stubEnv('JOURNAL_PATH', join(mkdtempSync(join(tmpdir(), 'cli-')), 'e.jsonl'));
  await expect(run(['--replay', 'scenario-a'])).rejects.toThrow('--replay запрещён в проде');
});

it('starts --replay outside production', async () => {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('PORT', '0');
  vi.stubEnv('JOURNAL_PATH', join(mkdtempSync(join(tmpdir(), 'cli-')), 'e.jsonl'));
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  await run(['--replay', 'scenario-a']);
  expect(log).toHaveBeenCalledWith(expect.stringContaining('replay=scenario-a'));
  log.mockRestore();
});
