/**
 * TC-API-UPL-01: a text export saved with an .xls name (282 of 1,232 corpus files) is
 * reported as the wrong file type (with the CSV explanation), not as "unreadable".
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import FormData from 'form-data';
import { configureApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';
import type { FastifyInstance } from 'fastify';

describe('TC-API-UPL: upload error codes', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await configureApp(loadEnv());
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  it('TC-API-UPL-01: tab-separated text named .xls → 415 UNSUPPORTED_FILE_TYPE', async () => {
    const form = new FormData();
    form.append('file', Buffer.from('DATE\tAMOUNT\n2001-01-02\t100\n'), 'export.xls');
    const res = await app.inject({
      method: 'POST',
      url: '/v1/analyses',
      headers: form.getHeaders(),
      payload: form,
    });
    expect(res.statusCode).toBe(415);
    expect(res.json().error.code).toBe('UNSUPPORTED_FILE_TYPE');
  }, 30000);
});

describe('TC-API-UPL-02: converting with scenarios: 0 (allowed by the schema)', () => {
  it('returns 200 with the saved-values check only, not a 500', async () => {
    const app = await configureApp(loadEnv());
    await app.ready();
    const { readFileSync } = await import('fs');
    const form = new FormData();
    form.append('file', readFileSync('demo/GOLD-01-pricing.xlsx'), 'GOLD-01-pricing.xlsx');
    const up = await app.inject({
      method: 'POST',
      url: '/v1/analyses',
      headers: form.getHeaders(),
      payload: form,
    });
    const res = await app.inject({
      method: 'POST',
      url: `/v1/analyses/${up.json().id}/reanimate`,
      payload: { scenarios: 0 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().proof.reproduced).toEqual({ cells: 12, of: 12 });
    await app.close();
  }, 60000);
});

describe('TC-API-SCEN-01: the demo server runs a fixed, smaller number of scenarios', () => {
  it('SCENARIOS_CAP limits the scenarios, and the summary does not mention a larger request', async () => {
    process.env.SCENARIOS_CAP = '5';
    const app = await configureApp(loadEnv());
    await app.ready();
    const { readFileSync } = await import('fs');
    const form = new FormData();
    form.append('file', readFileSync('demo/GOLD-01-pricing.xlsx'), 'GOLD-01-pricing.xlsx');
    const up = await app.inject({
      method: 'POST',
      url: '/v1/analyses',
      headers: form.getHeaders(),
      payload: form,
    });
    const res = await app.inject({
      method: 'POST',
      url: `/v1/analyses/${up.json().id}/reanimate`,
      payload: { scenarios: 100 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().proof.scenario.scenarios).toBeLessThanOrEqual(5);
    expect(res.json().summary).not.toContain('requested');
    await app.close();
    delete process.env.SCENARIOS_CAP;
  }, 60000);
});

describe('TC-LIM-04..05: limits enforced by the API and published to the page', () => {
  it('TC-LIM-04: a file over MAX_UPLOAD_MB → 413 FILE_TOO_LARGE naming the limit', async () => {
    process.env.MAX_UPLOAD_MB = '1';
    const app = await configureApp(loadEnv());
    await app.ready();
    const form = new FormData();
    form.append('file', Buffer.alloc(1.5 * 1024 * 1024, 1), 'big.xlsx');
    const res = await app.inject({
      method: 'POST',
      url: '/v1/analyses',
      headers: form.getHeaders(),
      payload: form,
    });
    expect(res.statusCode).toBe(413);
    expect(res.json().error).toMatchObject({ code: 'FILE_TOO_LARGE', details: { maxMb: 1 } });
    expect(res.json().error.message).toContain('1 MB');
    await app.close();
    delete process.env.MAX_UPLOAD_MB;
  }, 30000);

  it('TC-LIM-05: too many filled cells → 422 WORKBOOK_TOO_COMPLEX with the numbers; limits in /site-config.js', async () => {
    process.env.MAX_FILLED_CELLS = '20';
    const app = await configureApp(loadEnv());
    await app.ready();
    const { readFileSync } = await import('fs');
    const form = new FormData();
    form.append('file', readFileSync('demo/GOLD-03-payroll.xlsx'), 'GOLD-03-payroll.xlsx'); // not uploaded earlier in this file
    const res = await app.inject({
      method: 'POST',
      url: '/v1/analyses',
      headers: form.getHeaders(),
      payload: form,
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().error).toMatchObject({
      code: 'WORKBOOK_TOO_COMPLEX',
      details: { limit: 'FILLED_CELLS', value: 45, max: 20 },
    });
    const cfg = (await app.inject({ url: '/site-config.js' })).body;
    expect(cfg).toContain('"maxFilledCells":20');
    await app.close();
    delete process.env.MAX_FILLED_CELLS;
  }, 30000);
});
