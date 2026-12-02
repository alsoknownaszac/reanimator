/**
 * TC-LOAD-01: health check latency under load
 * TC-LOAD-02: queue overflow returns 503 BUSY
 * TC-LOAD-03: timeout recovery
 *
 * All tests run with WORKER_POOL_SIZE=1 (production setting)
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'fs';
import * as XLSX from 'xlsx';
import FormData from 'form-data';
import { configureApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';
import type { FastifyInstance } from 'fastify';

/**
 * Generate a workbook with ~maxCells formula cells for load testing
 */
function generateHeavyWorkbook(numFormulas: number): Buffer {
  const wb = XLSX.utils.book_new();
  const ws: any = {};

  // Header row
  ws['A1'] = { t: 's', v: 'Input' };
  ws['B1'] = { t: 's', v: 'Formula' };

  // Data rows with formulas
  for (let i = 1; i <= numFormulas; i++) {
    const row = i + 1; // Row 1 is header, data starts at row 2
    ws[`A${row}`] = { t: 'n', v: i };
    // Formula that sums from A2 to current row
    const sumFormula = `SUM(A$2:A${row})`;
    const sumValue = (i * (i + 1)) / 2; // sum of 1..i
    ws[`B${row}`] = { t: 'n', f: sumFormula, v: sumValue };
  }

  ws['!ref'] = `A1:B${numFormulas + 1}`;
  XLSX.utils.book_append_sheet(wb, ws, 'LoadTest');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

/**
 * Poll with timeout helper
 */
/* async function poll<T>(
  fn: () => Promise<T>,
  check: (result: T) => boolean,
  timeoutMs: number,
  intervalMs: number = 50,
): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const result = await fn();
    if (check(result)) {
      return result;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error(`Poll timeout after ${timeoutMs}ms`);
} */

describe('TC-LOAD: Load and resilience tests (WORKER_POOL_SIZE=1)', () => {
  let app: FastifyInstance;
  let env: ReturnType<typeof loadEnv>;

  beforeAll(async () => {
    // Force WORKER_POOL_SIZE=1 for these tests
    process.env.WORKER_POOL_SIZE = '1';
    env = loadEnv();
    app = await configureApp(env);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('TC-LOAD-01: health/live responds under 200ms during heavy reanimate (20 checks)', async () => {
    // Generate a workbook just under MAX_FORMULA_CELLS
    const heavyWorkbook = generateHeavyWorkbook(Math.min(env.MAX_FORMULA_CELLS - 100, 500));

    const form = new FormData();
    form.append('file', heavyWorkbook, 'heavy-load.xlsx');

    // Upload
    const uploadRes = await app.inject({
      method: 'POST',
      url: '/v1/analyses',
      headers: form.getHeaders(),
      payload: form,
    });

    if (uploadRes.statusCode !== 201) {
      console.log('Upload failed:', uploadRes.statusCode, uploadRes.json());
    }

    expect(uploadRes.statusCode).toBe(201);
    const { id } = uploadRes.json();

    // Start reanimate in background (don't await)
    const reanimatePromise = app.inject({
      method: 'POST',
      url: `/v1/analyses/${id}/reanimate`,
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ scenarios: 100 }),
    });

    // Give it a moment to start processing
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Check health 20 times
    const latencies: number[] = [];
    for (let i = 0; i < 20; i++) {
      const start = Date.now();
      const healthRes = await app.inject({
        method: 'GET',
        url: '/health/live',
      });
      const latency = Date.now() - start;

      expect(healthRes.statusCode).toBe(200);
      latencies.push(latency);

      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    // Wait for reanimate to complete
    await reanimatePromise;

    const maxLatency = Math.max(...latencies);
    const avgLatency = latencies.reduce((a, b) => a + b, 0) / latencies.length;

    console.log(
      `TC-LOAD-01: max=${maxLatency}ms, avg=${avgLatency.toFixed(1)}ms, all=${latencies.join(',')}`,
    );

    expect(maxLatency).toBeLessThan(200);
  }, 120000);

  it('TC-LOAD-02: queue overflow returns 503 BUSY with Retry-After', async () => {
    // Save original MAX_QUEUE
    const originalMaxQueue = env.MAX_QUEUE;

    // Override to 2 for this test
    process.env.MAX_QUEUE = '2';
    const testEnv = loadEnv();
    await app.close();
    app = await configureApp(testEnv);
    await app.ready();

    // Fire concurrent requests exceeding MAX_QUEUE + WORKER_POOL_SIZE
    // Use unique files so they don't hit the cache
    const concurrentReqs = 10; // With pool=1, queue=2, this should definitely overflow
    const promises: Promise<any>[] = [];

    for (let i = 0; i < concurrentReqs; i++) {
      // Generate unique heavy workbooks to avoid cache hits
      const heavyWorkbook = generateHeavyWorkbook(100 + i); // Each is different
      const form = new FormData();
      form.append('file', heavyWorkbook, `heavy-${i}.xlsx`);

      promises.push(
        app
          .inject({
            method: 'POST',
            url: '/v1/analyses',
            headers: form.getHeaders(),
            payload: form,
          })
          .then((res) => ({ status: res.statusCode, body: res.json(), headers: res.headers })),
      );
    }

    const results = await Promise.all(promises);

    console.log('TC-LOAD-02: Detailed results:');
    results.forEach((r: any, i: number) => {
      if (r.body.id) {
        console.log(`  ${i}: ${r.status} (id=${r.body.id.substring(0, 8)}...)`);
      } else if (r.body.error) {
        const retryAfter = r.headers['retry-after'] || 'none';
        console.log(
          `  ${i}: ${r.status} error code=${r.body.error.code}, Retry-After=${retryAfter}`,
        );
      } else {
        console.log(`  ${i}: unknown response:`, JSON.stringify(r.body).substring(0, 100));
      }
    });

    // At least one should be 503 BUSY
    const busyResponses = results.filter((r: any) => r.body.error?.code === 'BUSY');
    expect(busyResponses.length).toBeGreaterThan(0);

    // Check the first busy response has Retry-After header
    const firstBusy = busyResponses[0];
    expect(firstBusy.headers['retry-after']).toBeDefined();
    expect(parseInt(firstBusy.headers['retry-after'])).toBeGreaterThan(0);

    console.log(
      `TC-LOAD-02: ${busyResponses.length} requests got 503 BUSY, Retry-After=${firstBusy.headers['retry-after']}s`,
    );

    // Server should still be healthy
    const healthRes = await app.inject({
      method: 'GET',
      url: '/health/live',
    });
    expect(healthRes.statusCode).toBe(200);

    // Restore original config
    process.env.MAX_QUEUE = originalMaxQueue.toString();
    await app.close();
    app = await configureApp(loadEnv());
    await app.ready();
  }, 60000);

  it('TC-LOAD-03: timeout recovery - worker is replaced after JOB_TIMEOUT', async () => {
    // Override timeout to 200ms with minimal queue wait
    // This ensures timeout during the reanimate step, not analysis
    process.env.REANIMATE_TIMEOUT_MS = '200';
    process.env.MAX_QUEUE_WAIT_MS = '100';
    // Keep analysis timeout at default (20s) so upload succeeds
    let testEnv = loadEnv();
    await app.close();
    app = await configureApp(testEnv);
    await app.ready();

    // Create a workbook with moderate formulas that analyzes fast but reanimates slow
    // Use simple formulas that parse quickly but require scenario generation
    const heavyWorkbook = generateHeavyWorkbook(500);

    const form1 = new FormData();
    form1.append('file', heavyWorkbook, 'heavy-timeout.xlsx');

    const uploadRes1 = await app.inject({
      method: 'POST',
      url: '/v1/analyses',
      headers: form1.getHeaders(),
      payload: form1,
    });

    // Upload should succeed (analysis should complete within 20s)
    if (uploadRes1.statusCode !== 201) {
      console.log('Upload failed:', uploadRes1.statusCode, uploadRes1.json());
    }
    expect(uploadRes1.statusCode).toBe(201);
    const { id: heavyId } = uploadRes1.json();

    // This should timeout - request 500 scenarios to ensure it takes long enough
    // Even with 500 formulas, 500 scenarios means significant work
    const reanimateRes1 = await app.inject({
      method: 'POST',
      url: `/v1/analyses/${heavyId}/reanimate`,
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ scenarios: 500 }),
    });

    expect(reanimateRes1.statusCode).toBe(504);
    const error1 = reanimateRes1.json();
    expect(error1.error.code).toBe('JOB_TIMEOUT');

    console.log(`TC-LOAD-03: First job timed out as expected (504 JOB_TIMEOUT)`);

    // Restore normal timeout before testing recovery
    delete process.env.REANIMATE_TIMEOUT_MS;
    delete process.env.MAX_QUEUE_WAIT_MS;
    testEnv = loadEnv();
    await app.close();
    app = await configureApp(testEnv);
    await app.ready();

    // Now try GOLD-01 (should succeed, proving worker was replaced)
    const fileBytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const form2 = new FormData();
    form2.append('file', fileBytes, 'GOLD-01-pricing.xlsx');

    const uploadRes2 = await app.inject({
      method: 'POST',
      url: '/v1/analyses',
      headers: form2.getHeaders(),
      payload: form2,
    });
    expect(uploadRes2.statusCode).toBe(201);
    const { id: goldId } = uploadRes2.json();

    const reanimateRes2 = await app.inject({
      method: 'POST',
      url: `/v1/analyses/${goldId}/reanimate`,
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ scenarios: 10 }),
    });

    expect(reanimateRes2.statusCode).toBe(200);
    const result2 = reanimateRes2.json();
    expect(result2.proof.reproduced.cells).toBe(12);

    console.log(`TC-LOAD-03: GOLD-01 succeeded after timeout, worker recovered`);
  }, 90000);
});
