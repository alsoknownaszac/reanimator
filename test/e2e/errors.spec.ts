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

test('E2E-ERR-01: a file over 10 MB explains the limit and that it is open source', async ({
  page,
}) => {
  const big = Buffer.alloc(11 * 1024 * 1024, 1);
  big.write('PK\u0003\u0004', 0, 'binary');
  await uploadAndExpect(
    page,
    server.url,
    { name: 'big.xlsx', mimeType: XLSX_MIME, buffer: big },
    /larger than 10 MB.*open source/,
  );
});

test('E2E-ERR-02: more than 1,000 formulas explains the demo server limit', async ({ page }) => {
  const cells: Record<string, { v?: number; f?: string }> = { A1: { v: 1 } };
  for (let r = 2; r <= 1100; r++) cells[`A${r}`] = { f: `A${r - 1}+1` };
  await uploadAndExpect(
    page,
    server.url,
    { name: 'many.xlsx', mimeType: XLSX_MIME, buffer: workbook(cells) },
    /over 1,000.*run it yourself/,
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

test('E2E-ERR-07: while the server wakes up a banner shows, then clears by itself', async ({
  page,
}) => {
  let failures = 3;
  await page.route('**/health/ready', (route) =>
    failures-- > 0 ? route.abort() : route.continue(),
  );
  await page.goto(`${server.url}/app`);
  await expect(page.locator('#wakeupBanner')).toBeVisible();
  await expect(page.locator('#wakeupBanner')).toBeHidden({ timeout: 20_000 });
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
