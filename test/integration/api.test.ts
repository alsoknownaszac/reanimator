/**
 * TC-API-01..12: API route tests
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'fs';
import FormData from 'form-data';
import { configureApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';
import type { FastifyInstance } from 'fastify';

describe('TC-API: API Routes', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const env = loadEnv();
    app = await configureApp(env);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('TC-API-01: POST /v1/analyses', () => {
    it('uploads and analyzes GOLD-01', async () => {
      const fileBytes = readFileSync('demo/GOLD-01-pricing.xlsx');

      const form = new FormData();
      form.append('file', fileBytes, 'GOLD-01-pricing.xlsx');

      const response = await app.inject({
        method: 'POST',
        url: '/v1/analyses',
        headers: form.getHeaders(),
        payload: form,
      });

      expect(response.statusCode).toBe(201);
      const analysis = response.json();
      expect(analysis.id).toBeDefined();
      expect(analysis.fileName).toBe('GOLD-01-pricing.xlsx');
      expect(analysis.formulaCells).toBeGreaterThan(0);
      expect(analysis.inputs.length).toBeGreaterThan(0);
      expect(analysis.outputs.length).toBeGreaterThan(0);
      expect(analysis.expiresAt).toBeDefined();
    });

    it('returns FILE_MISSING when no file provided', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/v1/analyses',
        headers: { 'content-type': 'multipart/form-data' },
      });

      expect(response.statusCode).toBe(400);
      const error = response.json();
      expect(error.error.code).toBe('FILE_MISSING');
    });
  });

  describe('TC-API-02: GET /v1/analyses/:id', () => {
    let analysisId: string;

    beforeAll(async () => {
      // Upload first
      const fileBytes = readFileSync('demo/GOLD-01-pricing.xlsx');
      const form = new FormData();
      form.append('file', fileBytes, 'GOLD-01-pricing.xlsx');

      const response = await app.inject({
        method: 'POST',
        url: '/v1/analyses',
        headers: form.getHeaders(),
        payload: form,
      });

      analysisId = response.json().id;
    });

    it('returns analysis by ID', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/v1/analyses/${analysisId}`,
      });

      expect(response.statusCode).toBe(200);
      const analysis = response.json();
      expect(analysis.id).toBe(analysisId);
    });

    it('returns 404 for unknown ID', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/v1/analyses/nonexistent',
      });

      expect(response.statusCode).toBe(404);
      const error = response.json();
      expect(error.error.code).toBe('ANALYSIS_NOT_FOUND');
    });
  });

  describe('TC-API-03: POST /v1/analyses/:id/reanimate', () => {
    let analysisId: string;

    beforeAll(async () => {
      const fileBytes = readFileSync('demo/GOLD-01-pricing.xlsx');
      const form = new FormData();
      form.append('file', fileBytes, 'GOLD-01-pricing.xlsx');

      const response = await app.inject({
        method: 'POST',
        url: '/v1/analyses',
        headers: form.getHeaders(),
        payload: form,
      });

      analysisId = response.json().id;
    });

    it('reanimates analysis', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/v1/analyses/${analysisId}/reanimate`,
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ scenarios: 20 }),
      });

      expect(response.statusCode).toBe(200);
      const result = response.json();
      expect(result.id).toBe(analysisId);
      expect(result.generated.files).toContain('model.ts');

      // Proof should have reproduced object with cells/of properties
      expect(result.proof).toBeDefined();
      expect(result.proof.reproduced).toBeDefined();
      expect(result.proof.reproduced.cells).toBeGreaterThanOrEqual(0);
      expect(result.proof.reproduced.of).toBeGreaterThan(0);

      expect(result.health).toBeDefined();
    }, 30000);

    it('returns 404 for unknown ID', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/v1/analyses/nonexistent/reanimate',
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({}),
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe('TC-API-04: GET /v1/analyses/:id/download', () => {
    let analysisId: string;

    beforeAll(async () => {
      const fileBytes = readFileSync('demo/GOLD-01-pricing.xlsx');
      const form = new FormData();
      form.append('file', fileBytes, 'GOLD-01-pricing.xlsx');

      const uploadRes = await app.inject({
        method: 'POST',
        url: '/v1/analyses',
        headers: form.getHeaders(),
        payload: form,
      });

      analysisId = uploadRes.json().id;

      await app.inject({
        method: 'POST',
        url: `/v1/analyses/${analysisId}/reanimate`,
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ scenarios: 20 }),
      });
    }, 40000);

    it('downloads package', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/v1/analyses/${analysisId}/download`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toBe('application/zip');
      expect(response.headers['content-disposition']).toContain('attachment');
      expect(response.rawPayload.length).toBeGreaterThan(0);
    });

    it('returns 409 NOT_REANIMATED before reanimation', async () => {
      // Upload new file
      const fileBytes = readFileSync('demo/GOLD-02-loan.xlsx');
      const form = new FormData();
      form.append('file', fileBytes, 'GOLD-02-loan.xlsx');

      const uploadRes = await app.inject({
        method: 'POST',
        url: '/v1/analyses',
        headers: form.getHeaders(),
        payload: form,
      });

      const newId = uploadRes.json().id;

      const response = await app.inject({
        method: 'GET',
        url: `/v1/analyses/${newId}/download`,
      });

      expect(response.statusCode).toBe(409);
      const error = response.json();
      expect(error.error.code).toBe('NOT_REANIMATED');
    });
  });

  describe('TC-API-RATE: Rate limiting', () => {
    it('returns 429 on 4th upload within window (RATE_LIMIT_UPLOADS=3)', async () => {
      // Create a separate app instance with RATE_LIMIT_UPLOADS=3
      const testEnv = {
        ...loadEnv(),
        RATE_LIMIT_UPLOADS: 3,
        RATE_LIMIT_COMPUTE: 60,
      };
      const testApp = await configureApp(testEnv);
      await testApp.ready();

      try {
        // Use 3 different valid files
        const files = [
          'demo/GOLD-01-pricing.xlsx',
          'demo/GOLD-02-loan.xlsx',
          'demo/GOLD-04-errors.xlsx',
        ];

        const responses = [];

        for (let i = 0; i < 4; i++) {
          const filePath = files[i % files.length]!;
          const fileBytes = readFileSync(filePath);
          const form = new FormData();
          form.append('file', fileBytes, `upload-${i}.xlsx`);

          const response = await testApp.inject({
            method: 'POST',
            url: '/v1/analyses',
            headers: form.getHeaders(),
            payload: form,
          });

          responses.push(response);
        }

        // Because of idempotency, uploading the same file returns cached (doesn't count as new request)
        // So first 3 uploads will be: file0 (new), file1 (new), file2 (new)
        // 4th upload: file0 (cached) but should still hit rate limit on the route
        const rateLimitedResponse = responses.find((r) => r.statusCode === 429);
        expect(rateLimitedResponse).toBeDefined();
        const error = rateLimitedResponse!.json();
        expect(error.error.code).toBe('RATE_LIMITED');
      } finally {
        await testApp.close();
      }
    }, 60000);
  });

  describe('TC-API-05: POST /v1/analyses/:id/compute', () => {
    let analysisId: string;

    beforeAll(async () => {
      const fileBytes = readFileSync('demo/GOLD-01-pricing.xlsx');
      const form = new FormData();
      form.append('file', fileBytes, 'GOLD-01-pricing.xlsx');

      const uploadRes = await app.inject({
        method: 'POST',
        url: '/v1/analyses',
        headers: form.getHeaders(),
        payload: form,
      });

      analysisId = uploadRes.json().id;

      await app.inject({
        method: 'POST',
        url: `/v1/analyses/${analysisId}/reanimate`,
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ scenarios: 20 }),
      });
    }, 40000);

    it('computes outputs from inputs', async () => {
      // Test with no overrides - should return cached values
      const response1 = await app.inject({
        method: 'POST',
        url: `/v1/analyses/${analysisId}/compute`,
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ inputs: {} }),
      });

      expect(response1.statusCode).toBe(200);
      const result1 = response1.json();
      expect(result1.outputs).toBeDefined();

      // For GOLD-01, cached values should be:
      // invoice_C6: 97.25, invoice_D6: 7.78, invoice_E6: 105.03
      expect(result1.outputs.invoice_C6).toBeCloseTo(97.25, 2);
      expect(result1.outputs.invoice_D6).toBeCloseTo(7.78, 2);
      expect(result1.outputs.invoice_E6).toBeCloseTo(105.03, 2);

      // Test with override - change invoice_B2 (quantity) to 10
      const response2 = await app.inject({
        method: 'POST',
        url: `/v1/analyses/${analysisId}/compute`,
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ inputs: { invoice_B2: 10 } }),
      });

      expect(response2.statusCode).toBe(200);
      const result2 = response2.json();

      // With quantity = 10, invoice_C6 should be greater than 97.25
      expect(result2.outputs.invoice_C6).toBeGreaterThan(97.25);
    }, 10000);

    it('returns 400 INVALID_INPUT for unknown input key', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/v1/analyses/${analysisId}/compute`,
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({
          inputs: { unknown_key: 123 },
        }),
      });

      expect(response.statusCode).toBe(400);
      const error = response.json();
      expect(error.error.code).toBe('INVALID_INPUT');
    });

    it('returns 409 NOT_REANIMATED before reanimation', async () => {
      const fileBytes = readFileSync('demo/GOLD-02-loan.xlsx');
      const form = new FormData();
      form.append('file', fileBytes, 'GOLD-02-loan.xlsx');

      const uploadRes = await app.inject({
        method: 'POST',
        url: '/v1/analyses',
        headers: form.getHeaders(),
        payload: form,
      });

      const newId = uploadRes.json().id;

      const response = await app.inject({
        method: 'POST',
        url: `/v1/analyses/${newId}/compute`,
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ inputs: {} }),
      });

      expect(response.statusCode).toBe(409);
      const error = response.json();
      expect(error.error.code).toBe('NOT_REANIMATED');
    });
  });
});
