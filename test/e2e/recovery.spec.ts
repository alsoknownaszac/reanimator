/**
 * E2E-REUPLOAD-01: the server restarts between upload and convert (store wiped);
 * the app re-uploads the kept file and the person still gets results.
 * E2E-REUPLOAD-02: same, between convert and using the calculator / download.
 */
import { test, expect } from '@playwright/test';
import { LocalServer } from './server.js';

const server = new LocalServer(3311);

// Restarting a server is only possible locally
test.skip(!!process.env.E2E_BASE_URL, 'local only');

test.beforeAll(async () => {
  await server.start();
});
test.afterAll(async () => {
  await server.stop();
});

test('E2E-REUPLOAD-01: restart between upload and convert still produces results', async ({
  page,
}) => {
  const dialogs: string[] = [];
  page.on('dialog', async (d) => {
    dialogs.push(d.message());
    await d.dismiss();
  });
  const uploads: number[] = [];
  page.on('response', (r) => {
    if (r.request().method() === 'POST' && r.url().endsWith('/v1/analyses'))
      uploads.push(r.status());
  });
  await page.goto(`${server.url}/app`);
  await page.click('.sample-card[data-sample="GOLD-01-pricing.xlsx"]');
  await expect(page.locator('#step2')).toBeVisible();

  await server.restart();

  await page.click('#reanimateBtn');
  await expect(page.locator('#step3')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#summaryText')).toContainText('All 12 results match');
  await expect(page.locator('#reanimateError')).toHaveCount(0);
  expect(dialogs).toEqual([]);
  // the first upload, then the automatic re-upload after the restart
  expect(uploads).toEqual([201, 201]);
});

test('E2E-REUPLOAD-02: restart after convert; calculator and download still work', async ({
  page,
}) => {
  await page.goto(`${server.url}/app`);
  await page.click('.sample-card[data-sample="GOLD-01-pricing.xlsx"]');
  await page.click('#reanimateBtn');
  await expect(page.locator('#step3')).toBeVisible({ timeout: 60_000 });

  await server.restart();

  await page.click('.tab[data-tab="calculator"]');
  const qty = page.locator('#calc-input-widget_quantity');
  await qty.fill('4');
  await page.click('#computeBtn');
  const grand = page.locator('.calculator-output[data-id="grand_total"]');
  await expect(grand.locator('.calculator-output__was')).toContainText('was 105.03', {
    timeout: 60_000,
  });
  await expect(page.locator('#computeError')).toBeHidden();

  await server.restart();

  await page.click('.tab[data-tab="developer"]');
  const download = page.waitForEvent('download', { timeout: 60_000 });
  await page.click('#downloadBtn');
  expect((await download).suggestedFilename()).toBe('GOLD-01-pricing-reanimated.zip');
});
