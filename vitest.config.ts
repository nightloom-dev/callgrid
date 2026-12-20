import { defineConfig } from 'vitest/config';

// Unit tests: only src/ and tests/. e2e/ is run by Playwright; worker worktrees (.claude/, .longhaul/tmp/) have their own.
export default defineConfig({
  test: { include: ['src/**/*.test.ts', 'tests/**/*.test.ts'] },
});
