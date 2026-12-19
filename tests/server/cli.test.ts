import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { run } from '../../src/modules/server/cli.ts';

afterEach(() => vi.unstubAllEnvs());

it('refuses --replay in production before listening', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('PORT', '0');
  vi.stubEnv('JOURNAL_PATH', join(mkdtempSync(join(tmpdir(), 'cli-')), 'e.jsonl'));
  await expect(run(['--replay', 'scenario-a'])).rejects.toThrow('--replay is not allowed in production');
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

it('empty JOURNAL_PATH falls back to the default path', async () => {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('PORT', '0');
  vi.stubEnv('JOURNAL_PATH', '');
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'cli-'));
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  process.chdir(dir);
  try {
    await run(['--replay', 'scenario-a']);
  } finally {
    process.chdir(cwd);
    log.mockRestore();
  }
  expect(existsSync(join(dir, 'logs'))).toBe(true);
});
