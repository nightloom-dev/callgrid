import { defineConfig } from '@playwright/test';

// End-to-end tests in e2e/*.spec.ts.
// Uses $PORT or derives a deterministic port from the working directory path.
// Uncomment webServer below to auto-start the server during local runs.
const port = Number(process.env.PORT) || 4000 + [...process.cwd()].reduce((h, c) => (h * 31 + (c.codePointAt(0) ?? 0)) % 1000, 7);

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${port}` },
  // port, not url: Playwright does not treat a 404 on / as the server being ready.
  // webServer: { command: 'npm run start', port, env: { PORT: String(port) }, reuseExistingServer: !process.env.CI },
});
