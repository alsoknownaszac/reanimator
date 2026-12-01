/**
 * TC-NO-FORMULAS: Empty workbook handling
 * Tests that workbooks with no formulas return 422 NO_FORMULAS
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import XLSX from 'xlsx';

// Set test environment BEFORE any imports
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.LOG_LEVEL = 'error';

import type { FastifyInstance } from 'fastify';
import { configureApp } from '../../../src/app.js';
import { loadEnv } from '../../../src/config/env.js';

describe('TC-NO-FORMULAS: Empty workbook handling', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const env = loadEnv();
    app = await configureApp(env);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('should return 422 NO_FORMULAS for workbook with no formulas', async () => {
    // Create a minimal XLSX with no formulas in memory
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['No formulas', 123],
      ['Just', 'data'],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    const FormData = (await import('form-data')).default;
    const form = new FormData();
    form.append('file', buffer, {
      filename: 'empty.xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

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
  });

  it('should accept workbook with at least one formula', async () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([[1, 'placeholder']]);
    ws['B1'] = { f: 'A1+1', v: 2, t: 'n' };
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    const FormData = (await import('form-data')).default;
    const form = new FormData();
    form.append('file', buffer, {
      filename: 'with-formula.xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/analyses',
      headers: form.getHeaders(),
      payload: form,
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.body);
    expect(body.id).toBeDefined();
    expect(body.formulaCells).toBe(1);
  });
});
