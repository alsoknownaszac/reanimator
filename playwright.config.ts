import { defineConfig } from '@playwright/test';

// Browser journeys (npm run test:e2e). Not part of the pre-push hook.
// E2E_BASE_URL runs the read-only journeys against a deployed site instead of a local server.
// Chromium runs by default; add --project=firefox / --project=webkit for the other engines.
const use = { viewport: { width: 1280, height: 900 } };
export default defineConfig({
  testDir: 'test/e2e',
  timeout: 180_000,
  workers: 1,
  reporter: [['list']],
  projects: [
    { name: 'chromium', use: { ...use, browserName: 'chromium' } },
    { name: 'firefox', use: { ...use, browserName: 'firefox' } },
    { name: 'webkit', use: { ...use, browserName: 'webkit' } },
  ],
});
