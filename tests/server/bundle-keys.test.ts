// SPEC §10, ADR-0003: бандлы dist/ не содержат ключей.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../../', import.meta.url).pathname;
const secrets = { ANTHROPIC_API_KEY: 'sk-fake-anthropic-0fi46', MONID_API_KEY: 'fake-monid-0fi46', JWT_APP_SECRET: 'fake-jwt-0fi46', ENGINE_TOKEN_SECRET: 'fake-engine-0fi46' };

describe('бандлы dist/ без ключей', () => {
  it('нет имён секретов, process.env и их значений', () => {
    execFileSync('node', ['scripts/build.mjs'], { cwd: root, env: { ...process.env, ...secrets } });
    const files = readdirSync(`${root}dist`).filter((f) => /\.(js|html)$/.test(f));
    expect(files).toContain('engine.js');
    for (const f of files) {
      const text = readFileSync(`${root}dist/${f}`, 'utf8');
      for (const [name, value] of Object.entries(secrets)) {
        expect(text, `${f}: ${name}`).not.toContain(name);
        expect(text, `${f}: значение ${name}`).not.toContain(value);
      }
      expect(text, `${f}: process.env`).not.toContain('process.env');
    }
  }, 60_000);
});
