/**
 * E2E-ERR-01..08: every way an upload can fail shows a plain-English message with a next step.
 * Local only (uses purpose-built files and a server with a tiny rate limit).
 */
import { test, expect, type Page } from '@playwright/test';
import * as XLSX from 'xlsx';
import { LocalServer } from './server.js';

test.skip(!!process.env.E2E_BASE_URL, 'local only');

const server = new LocalServer(3313);
const limited = new LocalServer(3314, { RATE_LIMIT_UPLOADS: '2' });

test.beforeAll(async () => {
  await server.start();
  await limited.start();
});
test.afterAll(async () => {
  await server.stop();
  await limited.stop();
});

function workbook(cells: Record<string, { v?: number | string; f?: string }>): Buffer {
  const ws: XLSX.WorkSheet = { '!ref': 'A1:A1' };
  let maxRow = 1;
  for (const [addr, c] of Object.entries(cells)) {
    ws[addr] = c.f ? { t: 'n', v: 0, f: c.f } : { t: typeof c.v === 'number' ? 'n' : 's', v: c.v };
    maxRow = Math.max(maxRow, Number(addr.replace(/[A-Z]+/, '')));
  }
  ws['!ref'] = `A1:C${maxRow}`;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

async function uploadAndExpect(
  page: Page,
  base: string,
  file: { name: string; mimeType: string; buffer: Buffer },
  text: RegExp,
) {
  await page.goto(`${base}/app`);
  await page.setInputFiles('#fileInput', file);
  await expect(page.locator('#uploadError')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#uploadError')).toHaveText(text);
  await expect(page.locator('#step2')).toBeHidden();
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

test('E2E-ERR-01: a file over 2 MB is refused before uploading, naming the limit', async ({
  page,
}) => {
  const big = Buffer.alloc(11 * 1024 * 1024, 1);
  big.write('PK\u0003\u0004', 0, 'binary');
  await uploadAndExpect(
    page,
    server.url,
    { name: 'big.xlsx', mimeType: XLSX_MIME, buffer: big },
    /This file is 11\.0 MB\. This free demo server accepts files up to 2 MB\..*open source/,
  );
});

test('E2E-ERR-02: more than 1,000 formulas explains the demo server limit', async ({ page }) => {
  const cells: Record<string, { v?: number; f?: string }> = { A1: { v: 1 } };
  for (let r = 2; r <= 1100; r++) cells[`A${r}`] = { f: `A${r - 1}+1` };
  await uploadAndExpect(
    page,
    server.url,
    { name: 'many.xlsx', mimeType: XLSX_MIME, buffer: workbook(cells) },
    /This workbook has 1,099 formulas\. This free demo server handles up to 1,000.*own computer/,
  );
});

test('E2E-ERR-03: a text file renamed to .xlsx is refused in plain words', async ({ page }) => {
  await uploadAndExpect(
    page,
    server.url,
    {
      name: 'notes.xlsx',
      mimeType: XLSX_MIME,
      buffer: Buffer.from('just some text, not a spreadsheet'),
    },
    /isn't supported.*\.xlsx/,
  );
});

test('E2E-ERR-04: a damaged .xlsx says it could not be read', async ({ page }) => {
  const damaged = Buffer.concat([Buffer.from('PK\u0003\u0004', 'binary'), Buffer.alloc(2000, 7)]);
  await uploadAndExpect(
    page,
    server.url,
    { name: 'damaged.xlsx', mimeType: XLSX_MIME, buffer: damaged },
    /couldn't read this spreadsheet|isn't supported/,
  );
});

test('E2E-ERR-05: a workbook without formulas says there is nothing to convert', async ({
  page,
}) => {
  await uploadAndExpect(
    page,
    server.url,
    {
      name: 'plain.xlsx',
      mimeType: XLSX_MIME,
      buffer: workbook({ A1: { v: 'Name' }, A2: { v: 3 } }),
    },
    /doesn't contain any formulas/,
  );
});

test('E2E-ERR-06: too many uploads asks the person to wait', async ({ page }) => {
  const file = {
    name: 'ok.xlsx',
    mimeType: XLSX_MIME,
    buffer: workbook({ A1: { v: 2 }, A2: { f: 'A1*2' } }),
  };
  for (let i = 0; i < 2; i++) {
    await page.goto(`${limited.url}/app`);
    await page.setInputFiles('#fileInput', file);
    await expect(page.locator('#step2')).toBeVisible({ timeout: 30_000 });
  }
  await uploadAndExpect(page, limited.url, file, /Too many requests.*wait/);
});

test('E2E-ERR-07a: opening the page never shows "waking up" (the page loaded, so the server is awake)', async ({
  page,
}) => {
  await page.route('**/health/ready', (route) => route.abort());
  await page.goto(`${server.url}/app`);
  await page.waitForTimeout(4000);
  await expect(page.locator('#wakeupBanner')).toBeHidden();
});

test('E2E-ERR-07b: if the server is down during an upload, the page waits for it, then carries on by itself', async ({
  page,
}) => {
  let uploadFailures = 1;
  let healthFailures = 2;
  await page.route('**/v1/analyses', (route) =>
    uploadFailures-- > 0 ? route.abort('connectionrefused') : route.continue(),
  );
  await page.route('**/health/ready', (route) =>
    healthFailures-- > 0 ? route.abort('connectionrefused') : route.continue(),
  );
  await page.goto(`${server.url}/app`);
  await page.click('.sample-card[data-sample="GOLD-01-pricing.xlsx"]');
  await expect(page.locator('#wakeupBanner')).toBeVisible();
  await expect(page.locator('#wakeupText')).toContainText('starting up');
  await expect(page.locator('#step2')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#wakeupBanner')).toBeHidden();
});

test('E2E-ERR-07c: a slow answer shows a calm note, which clears when the answer arrives', async ({
  page,
}) => {
  await page.route('**/v1/analyses', async (route) => {
    await new Promise((r) => setTimeout(r, 8000));
    await route.continue();
  });
  await page.goto(`${server.url}/app`);
  await page.click('.sample-card[data-sample="GOLD-01-pricing.xlsx"]');
  await expect(page.locator('#wakeupBanner')).toBeVisible({ timeout: 7500 });
  await expect(page.locator('#step2')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#wakeupBanner')).toBeHidden();
});

test('E2E-ERR-08: a network failure during upload gives a message, not a crash', async ({
  page,
}) => {
  await page.goto(`${server.url}/app`);
  await page.route('**/v1/analyses', (route) => route.abort());
  await page.setInputFiles('#fileInput', {
    name: 'ok.xlsx',
    mimeType: XLSX_MIME,
    buffer: workbook({ A1: { v: 2 }, A2: { f: 'A1*2' } }),
  });
  await expect(page.locator('#uploadError')).toHaveText(/Network error|server unavailable/);
});

test('E2E-ERR-09: too many filled cells names both numbers', async ({ page }) => {
  const cells: Record<string, { v?: number; f?: string }> = { A1: { f: 'B1*2' } };
  for (let r = 1; r <= 10500; r++) cells[`B${r}`] = { v: r };
  await uploadAndExpect(
    page,
    server.url,
    { name: 'wide.xlsx', mimeType: XLSX_MIME, buffer: workbook(cells) },
    /This workbook has 10,501 filled cells\. This free demo server handles up to 10,000/,
  );
});

test('E2E-ERR-10: too many sheets names both numbers', async ({ page }) => {
  const wb = XLSX.utils.book_new();
  for (let i = 1; i <= 21; i++) {
    XLSX.utils.book_append_sheet(
      wb,
      {
        '!ref': 'A1:A2',
        A1: { t: 'n', v: i },
        A2: { t: 'n', v: i * 2, f: 'A1*2' },
      } as XLSX.WorkSheet,
      `S${i}`,
    );
  }
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  await uploadAndExpect(
    page,
    server.url,
    { name: 'sheets.xlsx', mimeType: XLSX_MIME, buffer },
    /This workbook has 21 sheets\. This free demo server handles up to 20/,
  );
});

test('E2E-LIM-01: the upload screen states what this server can handle', async ({ page }) => {
  await page.goto(`${server.url}/app`);
  await expect(page.locator('#limitsNote')).toHaveText(
    "This free demo server runs on a small machine. It handles workbooks up to 2 MB, 1,000 formulas, 10,000 filled cells and 20 sheets, one conversion at a time. Bigger workbooks work when you run Reanimator yourself (it's open source).",
  );
});
