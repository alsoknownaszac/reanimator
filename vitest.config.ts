import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    exclude: [
      'dist/**',
      'node_modules/**',
      '**/node_modules/**',
      '**/.{idea,git,cache,output,temp}/**',
      'test/property/**',
      'test/flow/**',
      'test/e2e/**',
    ],
  },
});
