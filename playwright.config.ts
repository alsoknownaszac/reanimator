import { defineConfig } from '@playwright/test';

// Browser journeys (npm run test:e2e). Not part of the pre-push hook.
// E2E_BASE_URL runs the read-only journeys against a deployed site instead of a local server.
export default defineConfig({
  testDir: 'test/e2e',
  timeout: 180_000,
  workers: 1,
  reporter: [['list']],
  use: { viewport: { width: 1280, height: 900 } },
});
