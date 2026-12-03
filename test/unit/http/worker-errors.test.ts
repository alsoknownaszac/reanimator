/**
 * TC-WORKER-ERR: Worker error propagation
 * Tests that errors raised inside workers reach the client with correct status and code
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import XLSX from 'xlsx';

// Set test environment BEFORE any imports
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.LOG_LEVEL = 'error';

import type { FastifyInstance } from 'fastify';
import { configureApp } from '../../../src/app.js';
import { loadEnv } from '../../../src/config/env.js';

describe('TC-WORKER-ERR: Worker error propagation', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const env = loadEnv();
    app = await configureApp(env);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('NO_FORMULAS raised in worker returns 422 NO_FORMULAS to client', async () => {
    // Create workbook with no formulas
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['A', 'B'],
      [1, 2],
      [3, 4],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    const FormData = (await import('form-data')).default;
    const form = new FormData();
    form.append('file', buffer, 'no-formulas.xlsx');

    const response = await app.inject({
      method: 'POST',
      url: '/v1/analyses',
      headers: form.getHeaders(),
      payload: form,
    });

    expect(response.statusCode).toBe(422);
    const body = JSON.parse(response.body);
    expect(body.error.code).toBe('NO_FORMULAS');
    expect(body.error.message).toContain('no formula');
  }, 30000);

  it('WORKBOOK_TOO_COMPLEX raised in worker returns 422 WORKBOOK_TOO_COMPLEX to client', async () => {
    // Create workbook with many formulas (will check against default limit of 20000)
    // For this test, temporarily lower the limit
    const originalLimit = process.env.MAX_FORMULA_CELLS;
    const originalApp = app;

    try {
      process.env.MAX_FORMULA_CELLS = '5';

      // Close and recreate app with new limit
      await app.close();
      const env = loadEnv();
      app = await configureApp(env);
      await app.ready();

      const wb = XLSX.utils.book_new();
      const ws: any = {};

      // Create 10 formula cells (exceeds limit of 5)
      for (let i = 1; i <= 10; i++) {
        ws[`A${i}`] = { t: 'n', v: i };
        ws[`B${i}`] = { t: 'n', f: `A${i}*2`, v: i * 2 };
      }
      ws['!ref'] = 'A1:B10';
      XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

      const FormData = (await import('form-data')).default;
      const form = new FormData();
      form.append('file', buffer, 'too-complex.xlsx');

      const response = await app.inject({
        method: 'POST',
        url: '/v1/analyses',
        headers: form.getHeaders(),
        payload: form,
      });

      expect(response.statusCode).toBe(422);
      const body = JSON.parse(response.body);
      expect(body.error.code).toBe('WORKBOOK_TOO_COMPLEX');
      expect(body.error.details).toBeDefined();
    } finally {
      // Restore original config
      if (originalLimit) {
        process.env.MAX_FORMULA_CELLS = originalLimit;
      } else {
        delete process.env.MAX_FORMULA_CELLS;
      }

      // Recreate app with original config
      await app.close();
      app = await configureApp(loadEnv());
      await app.ready();
    }
  }, 30000);

  it('WORKBOOK_UNREADABLE raised in worker returns 422 WORKBOOK_UNREADABLE to client', async () => {
    // A damaged .xlsx: zip magic bytes, then garbage. (Plain text is a different case:
    // it is not a spreadsheet at all → 415 UNSUPPORTED_FILE_TYPE, per R2.3 / TC-API-UPL-01.)
    const FormData = (await import('form-data')).default;
    const form = new FormData();
    const damaged = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(2000, 7)]);
    form.append('file', damaged, 'invalid.xlsx');

    const response = await app.inject({
      method: 'POST',
      url: '/v1/analyses',
      headers: form.getHeaders(),
      payload: form,
    });

    expect(response.statusCode).toBe(422);
    const body = JSON.parse(response.body);
    expect(body.error.code).toBe('WORKBOOK_UNREADABLE');
  });
});
