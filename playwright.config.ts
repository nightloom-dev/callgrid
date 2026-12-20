import { defineConfig } from '@playwright/test';

// One e2e/ac-<n>.spec.ts file per scenario in docs/spec/ACCEPTANCE.md.
// Each worktree has its own port (workers run e2e in parallel): $PORT or derived from the path, the same formula as in
// `scripts/hydrate worker`. Once the app exists, uncomment webServer (the start command from M0).
const port = Number(process.env.PORT) || 4000 + [...process.cwd()].reduce((h, c) => (h * 31 + (c.codePointAt(0) ?? 0)) % 1000, 7);

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${port}` },
  // port, not url: Playwright does not treat a 404 on / as the server being ready.
  // webServer: { command: 'npm run start', port, env: { PORT: String(port) }, reuseExistingServer: !process.env.CI },
});
