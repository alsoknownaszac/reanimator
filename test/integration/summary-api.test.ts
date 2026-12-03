/**
 * TC-API-SUM-01..02: the analysis response carries the plain-English summary,
 * and the reanimate explanation carries counted table rows.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'fs';
import FormData from 'form-data';
import { configureApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';
import type { FastifyInstance } from 'fastify';

describe('TC-API-SUM: summary in API responses', () => {
  let app: FastifyInstance;
  let analysis: any;

  beforeAll(async () => {
    app = await configureApp(loadEnv());
    await app.ready();
    const form = new FormData();
    form.append('file', readFileSync('demo/wa-federal-leases.xlsx'), 'wa-federal-leases.xlsx');
    const res = await app.inject({
      method: 'POST',
      url: '/v1/analyses',
      headers: form.getHeaders(),
      payload: form,
    });
    expect(res.statusCode).toBe(201);
    analysis = res.json();
  }, 60000);

  afterAll(async () => {
    await app.close();
  });

  it('TC-API-SUM-01: POST and GET /v1/analyses return the same summary with input ids', async () => {
    expect(analysis.summary.settings.map((s: any) => s.display)).toEqual([
      'Dec 1, 2026',
      '12',
      '$32.50',
      'SEATTLE',
    ]);
    expect(analysis.summary.settings[0].id).toBe('report_date_value');
    expect(analysis.summary.tables[0].rows).toBe(186);
    expect(analysis.summary.results.count).toBe(11);

    const get = await app.inject({ method: 'GET', url: `/v1/analyses/${analysis.id}` });
    expect(get.json().summary).toEqual(analysis.summary);
  });

  it('TC-API-SUM-02: reanimate explanation has counted rows and per-row markers', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/v1/analyses/${analysis.id}/reanimate`,
      payload: { scenarios: 5 },
    });
    expect(res.statusCode).toBe(200);
    const e = res.json().explanation;
    expect(e.inputs.tableInputs[0]).toMatchObject({ tableName: 'Leases', rows: 186, columns: 5 });
    expect(e.steps.filter((s: any) => s.perRow).map((s: any) => s.label)).toEqual([
      'Months remaining',
      'Expiring soon',
      'Estimated annual rent',
      'Occupied sq ft',
    ]);
  }, 120000);
});
