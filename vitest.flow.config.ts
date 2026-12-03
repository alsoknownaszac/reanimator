import { defineConfig } from 'vitest/config';

// Flow and load tests: timing-sensitive, run in CI (npm run test:flow), not in the pre-push hook.
export default defineConfig({
  test: {
    include: ['test/flow/**/*.test.ts'],
  },
});
