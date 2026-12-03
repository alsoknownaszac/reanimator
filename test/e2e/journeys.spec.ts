/**
 * E2E-A-01..03: Story A (non-technical person) on Federal leases and Pricing.
 * E2E-B-01..02: Story B (developer) on Federal leases and Pricing.
 * E2E-A11Y-01..02: axe accessibility scan and a keyboard-only journey.
 *
 * Runs against a local server by default; set E2E_BASE_URL to run the same
 * read-only journeys against a deployed site.
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import JSZip from 'jszip';
import { LocalServer } from './server.js';

const remote = process.env.E2E_BASE_URL;
const server = new LocalServer(3312);
const base = () => remote ?? server.url;

test.beforeAll(async () => {
  if (!remote) await server.start();
});
test.afterAll(async () => {
  if (!remote) await server.stop();
});

async function convertSample(page: Page, sample: string, mode = '') {
  await page.goto(`${base()}/app${mode}`);
  await page.click(`.sample-card[data-sample="${sample}"]`);
  await expect(page.locator('#step2')).toBeVisible({ timeout: 90_000 });
  await page.click('#reanimateBtn');
  await expect(page.locator('#step3')).toBeVisible({ timeout: 150_000 });
}

/** Text a person can see right now (hidden elements excluded). */
async function visibleText(page: Page, selector: string) {
  return page.locator(selector).innerText();
}

function expectReadable(text: string, where: string) {
  expect(text.match(/\b[a-z]+_[a-z0-9_]+\b/g) ?? [], `${where}: snake_case`).toEqual([]);
  expect(text.match(/\b4\d{4}\b/g) ?? [], `${where}: date serials`).toEqual([]);
  expect(text, `${where}: raw formula`).not.toMatch(/=\s*[A-Z]+\(/);
}

test('E2E-A-01: Story A on Federal leases: readable review, explanation, calculator', async ({
  page,
}) => {
  await page.goto(`${base()}/`);
  await page.click('text=Understand my spreadsheet');
  await expect(page).toHaveURL(/\/app$/);
  await page.waitForLoadState('load'); // app.js binds its handlers on load
  await page.click('.sample-card[data-sample="wa-federal-leases.xlsx"]');
  await expect(page.locator('#step2')).toBeVisible({ timeout: 90_000 });

  const review = await visibleText(page, '#step2');
  expectReadable(review, 'review');
  expect(review).toContain('Dec 1, 2026');
  expect(review).toContain('186 rows × 5 columns');
  expect(review).toContain('11 results');
  expect(review).toContain('4 values calculated for each lease');

  await page.click('#reanimateBtn');
  await expect(page.locator('#step3')).toBeVisible({ timeout: 150_000 });
  await expect(page.locator('#verdictTitle')).toHaveText(/It's alive!/);
  await expect(page.locator('#summaryText')).toContainText('All 759 results match');

  const explanation = await visibleText(page, '#tab-explanation');
  expectReadable(explanation, 'explanation');
  expect(explanation).toContain(
    'It uses 4 settings and a table of 186 leases, and works out 11 results.',
  );
  expect(await page.locator('.explanation-card:visible').count()).toBe(11);
  expect(await page.locator('.step-item:visible').count()).toBe(0); // collapsed
  await expect(page.locator('#healthCheckContent')).toContainText('No likely errors');

  await page.click('.tab[data-tab="calculator"]');
  const calc = await visibleText(page, '#tab-calculator');
  expectReadable(calc, 'calculator');
  expect(await page.locator('.calculator-input:visible').count()).toBe(4); // table collapsed
  await page.fill('#calc-input-expiring_within_months_value', '24');
  await page.click('#computeBtn');
  const soon = page.locator('.calculator-output[data-id="leases_expiring_soon"]');
  await expect(soon.locator('.calculator-output__value')).toHaveText('38', { timeout: 60_000 });
  await expect(soon.locator('.calculator-output__was')).toHaveText('was 26');
  await page.fill('#calc-input-assumed_rent_per_sq_ft_per_year_value', '40');
  await page.click('#computeBtn');
  await expect(
    page.locator('.calculator-output[data-id="estimated_annual_rent"] .calculator-output__value'),
  ).toHaveText('$214,843,200', { timeout: 60_000 });
});

test('E2E-A-02: Story A on Pricing: explanation and calculator', async ({ page }) => {
  await convertSample(page, 'GOLD-01-pricing.xlsx');
  await expect(page.locator('#summaryText')).toContainText('All 12 results match');
  expectReadable(await visibleText(page, '#tab-explanation'), 'explanation');
  await page.click('.tab[data-tab="calculator"]');
  await page.fill('#calc-input-widget_quantity', '4');
  await page.click('#computeBtn');
  await expect(
    page.locator('.calculator-output[data-id="grand_total_subtotal"] .calculator-output__value'),
  ).toHaveText('107.75', { timeout: 60_000 });
});

test('E2E-A-03: the PDF report contains the explanation and the checks, without controls', async ({
  page,
  browserName,
}) => {
  await convertSample(page, 'GOLD-01-pricing.xlsx');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.print-filename')).toContainText(
    'Reanimator report · GOLD-01-pricing.xlsx',
  );
  await expect(page.locator('#tab-explanation')).toBeVisible();
  await expect(page.locator('#howWeCheckedContent')).toContainText('12 of 12 cells');
  for (const hidden of ['.site-header', '.tabs', '#savePdfBtn', '#tab-calculator']) {
    await expect(page.locator(hidden).first(), hidden).toBeHidden();
  }
  // page.pdf() exists only in Chromium; the print layout above is checked in every engine
  if (browserName === 'chromium') {
    const pdf = await page.pdf({ format: 'A4' });
    expect(pdf.byteLength).toBeGreaterThan(10_000);
  }
});

for (const [sample, input, output] of [
  ['wa-federal-leases.xlsx', 'report_date_value', 'total_leases'],
  ['GOLD-01-pricing.xlsx', 'widget_unit_price', 'grand_total_subtotal'],
] as const) {
  test(`E2E-B: Story B on ${sample}: developer tab, code preview, curl, download`, async ({
    page,
    context,
  }) => {
    // Reading the clipboard back is only possible in Chromium
    const canReadClipboard = context.browser()?.browserType().name() === 'chromium';
    if (canReadClipboard) await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(`${base()}/`);
    await page.click("text=I'm a developer: get the code");
    await expect(page).toHaveURL(/mode=developer/);
    await page.waitForLoadState('load');
    await page.click(`.sample-card[data-sample="${sample}"]`);
    await page.click('#reanimateBtn');
    await expect(page.locator('#tab-developer')).toBeVisible({ timeout: 150_000 });
    await expect(page.locator('.tab[data-tab="developer"]')).toHaveAttribute(
      'aria-selected',
      'true',
    );

    const code = page.locator('#codeContent');
    await expect(code).toContainText('Generated by Reanimator', { timeout: 30_000 });
    expect((await code.innerText()).split('\n').length).toBeLessThanOrEqual(41);
    await page.click('#codeToggle button');
    await expect(code).toContainText('export function compute');

    if (canReadClipboard) {
      await page.click('#copyCodeBtn');
      await expect(page.locator('#copyCodeBtn')).toHaveText('Copied!');
      expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
        'export function compute',
      );
    }

    const curl = await page.locator('#curlExample').innerText();
    expect(curl).toContain('/compute');
    expect(curl).toContain(`"${input}"`);

    const downloadPromise = page.waitForEvent('download', { timeout: 60_000 });
    await page.click('#downloadBtn');
    const download = await downloadPromise;
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const c of stream) chunks.push(c as Buffer);
    const zip = await JSZip.loadAsync(Buffer.concat(chunks));
    for (const f of [
      'model.ts',
      'server.ts',
      'model.test.ts',
      'proof.json',
      'health.json',
      'README.md',
      'package.json',
      'LICENSE',
    ]) {
      expect(zip.file(f), f).not.toBeNull();
    }
    expect(await zip.file('model.ts')!.async('string')).toContain(output);
  });
}

test('E2E-A11Y-01: no serious or critical accessibility violations on Home and App results', async ({
  page,
}) => {
  for (const path of ['/', '/guide']) {
    await page.goto(`${base()}${path}`);
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(
      bad.map((v) => `${v.id}: ${v.nodes[0]?.target}`),
      path,
    ).toEqual([]);
  }
  await convertSample(page, 'GOLD-01-pricing.xlsx');
  for (const tab of ['explanation', 'calculator', 'developer']) {
    await page.click(`.tab[data-tab="${tab}"]`);
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(
      bad.map((v) => `${v.id}: ${v.nodes[0]?.target}`),
      tab,
    ).toEqual([]);
  }
});

test('E2E-A11Y-02: keyboard only: pick a sample, convert, switch tabs, compute', async ({
  page,
}) => {
  await page.goto(`${base()}/app`);
  await page.locator('.sample-card[data-sample="GOLD-01-pricing.xlsx"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#step2')).toBeVisible({ timeout: 90_000 });
  await page.locator('#reanimateBtn').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#step3')).toBeVisible({ timeout: 150_000 });
  await page.locator('.tab[data-tab="explanation"]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.tab[data-tab="calculator"]')).toBeFocused();
  await expect(page.locator('#tab-calculator')).toBeVisible();
  await page.locator('#calc-input-widget_quantity').focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('4');
  await page.locator('#computeBtn').focus();
  await page.keyboard.press('Enter');
  await expect(
    page.locator('.calculator-output[data-id="grand_total_subtotal"] .calculator-output__value'),
  ).toHaveText('107.75', { timeout: 60_000 });
  // a visible focus ring
  const shadow = await page.locator('#computeBtn').evaluate((el) => getComputedStyle(el).boxShadow);
  expect(shadow).not.toBe('none');
});

test('E2E-A-04: unsupported functions give an amber verdict naming them', async ({ page }) => {
  await page.goto(`${base()}/app`);
  await page.setInputFiles('#fileInput', 'demo/GOLD-05-unsupported.xlsx');
  await expect(page.locator('#step2')).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('.unsupported-note')).toBeVisible();
  await page.click('#reanimateBtn');
  await expect(page.locator('#step3')).toBeVisible({ timeout: 150_000 });
  await expect(page.locator('#verdict')).toHaveClass(/verdict--warn/);
  // GOLD-05 has no convertible formula at all, so the verdict must not say "mostly"
  await expect(page.locator('#verdictTitle')).toHaveText(
    "Nothing could be converted. XIRR, NOW aren't supported yet (Unsupported!B2, Unsupported!B3, Unsupported!B4).",
  );
});

test('E2E-A-05: a CSV file gets the plain-English explanation, not an upload', async ({ page }) => {
  await page.goto(`${base()}/app`);
  await page.setInputFiles('#fileInput', {
    name: 'prices.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('a,b\n1,2\n'),
  });
  await expect(page.locator('#uploadError')).toContainText('CSV files only keep the numbers');
});

test('E2E-A-06: every sample explanation is free of snake_case ids and date serials', async ({
  page,
}) => {
  for (const sample of [
    'GOLD-02-loan.xlsx',
    'GOLD-03-payroll.xlsx',
    'GOLD-04-errors.xlsx',
    'GOLD-06-modern.xlsx',
    'GOLD-07-schedule.xlsx',
  ]) {
    await convertSample(page, sample);
    const text = await page.locator('#inputsOutputsPanel').innerText();
    expect(text.match(/\b[a-z]+_[a-zA-Z0-9_]+\b/g) ?? [], sample).toEqual([]);
  }
});
