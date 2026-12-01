/**
 * TC-ERR-01: Domain error returns envelope
 * TC-ERR-02: Unexpected error returns 500 INTERNAL
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';

// Set test environment BEFORE any imports that call loadEnv()
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.LOG_LEVEL = 'error';

import { configureApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';

describe('Error handling', () => {
  let app: Awaited<ReturnType<typeof configureApp>>;

  beforeAll(async () => {
    const env = loadEnv();
    app = await configureApp(env);

    // Register test routes BEFORE calling ready()
    app.get('/test/domain-error', async () => {
      const { DomainError } = await import('../../src/http/schemas/errors.js');
      throw new DomainError('FILE_MISSING', 'No file provided');
    });

    app.get('/test/unexpected-error', async () => {
      throw new Error('Something went wrong');
    });

    await app.ready();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('TC-ERR-01: should return error envelope for domain errors', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/test/domain-error',
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body).toHaveProperty('error');
    expect(body.error).toHaveProperty('code', 'FILE_MISSING');
    expect(body.error).toHaveProperty('message', 'No file provided');
    expect(body.error).toHaveProperty('requestId');
    expect(body.error).not.toHaveProperty('stack');
    expect(response.headers['x-request-id']).toBeDefined();
  });

  it('TC-ERR-02: should return 500 INTERNAL for unexpected errors', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/test/unexpected-error',
    });

    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body).toHaveProperty('error');
    expect(body.error).toHaveProperty('code', 'INTERNAL');
    expect(body.error).toHaveProperty('message');
    expect(body.error).toHaveProperty('requestId');
    expect(body.error).not.toHaveProperty('stack');
    expect(body.error.message).not.toContain('Something went wrong'); // Sanitized
    expect(response.headers['x-request-id']).toBeDefined();
  });
});
