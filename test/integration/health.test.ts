/**
 * TC-HEALTH-01: /health/live returns 200
 * TC-HEALTH-02: /health/ready returns 200
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

// Set test environment BEFORE any imports that call loadEnv()
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.LOG_LEVEL = 'error';

import { configureApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';

describe('Health endpoints', () => {
  let app: Awaited<ReturnType<typeof configureApp>>;

  beforeAll(async () => {
    const env = loadEnv();
    app = await configureApp(env);
    await app.ready();
  }, 30000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('TC-HEALTH-01: should return 200 with status ok for /health/live', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health/live',
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body).toEqual({ status: 'ok' });
  });

  it('TC-HEALTH-02: should return 200 for /health/ready when config is valid', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health/ready',
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body).toEqual({ status: 'ok' });
  });
});
