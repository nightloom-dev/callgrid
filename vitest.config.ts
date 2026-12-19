import { defineConfig } from 'vitest/config';

// Unit tests only (src/ and tests/). End-to-end tests in e2e/ are run by Playwright.
export default defineConfig({
  test: { include: ['src/**/*.test.ts', 'tests/**/*.test.ts'] },
});
