/**
 * TC-OPENAPI-01: OpenAPI drift detection
 * Tests that docs/openapi.json matches the current Fastify schemas
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// Set test environment BEFORE any imports that call loadEnv()
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.LOG_LEVEL = 'error';

import { configureApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';

describe('TC-OPENAPI-01: OpenAPI drift detection', () => {
  let app: Awaited<ReturnType<typeof configureApp>>;

  beforeAll(async () => {
    const env = loadEnv();
    app = configureApp(env);
    await app.ready();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('should fail when docs/openapi.json differs from generated spec', async () => {
    const currentSpec = JSON.stringify(app.swagger(), null, 2) + '\n';
    const committedSpec = readFileSync('docs/openapi.json', 'utf-8');

    const currentHash = createHash('sha256').update(currentSpec).digest('hex');
    const committedHash = createHash('sha256')
      .update(committedSpec)
      .digest('hex');

    expect(currentHash).toBe(committedHash);
  });
});
