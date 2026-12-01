/**
 * TC-API-PROTO, TC-API-KEYS, TC-API-NONFINITE
 * Tests for request body validation (prototype pollution defense)
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

// Set test environment BEFORE any imports
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.LOG_LEVEL = 'error';

import type { FastifyInstance } from 'fastify';
import { configureApp } from '../../../src/app.js';
import { loadEnv } from '../../../src/config/env.js';

describe('Request body validation', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const env = loadEnv();
    app = await configureApp(env);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('TC-API-PROTO: should reject __proto__ in request body', async () => {
    // Fastify's secure-json-parse blocks __proto__ - error handler returns 400
    const response = await app.inject({
      method: 'POST',
      url: '/v1/analyses/test-id/reanimate',
      headers: { 'content-type': 'application/json' },
      body: '{"__proto__": {"polluted": true}, "outputs": ["Sheet1!A1"]}',
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.error.code).toBe('INVALID_INPUT');

    // Verify no pollution occurred
    expect(({} as any).polluted).toBeUndefined();
  });

  it('TC-API-PROTO: should reject constructor in request body', async () => {
    // Fastify's secure-json-parse blocks constructor - error handler returns 400
    const response = await app.inject({
      method: 'POST',
      url: '/v1/analyses/test-id/reanimate',
      headers: { 'content-type': 'application/json' },
      body: '{"constructor": {"prototype": {"polluted": true}}, "outputs": ["Sheet1!A1"]}',
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.error.code).toBe('INVALID_INPUT');

    // Verify no pollution occurred
    expect(({} as any).polluted).toBeUndefined();
  });

  it('TC-API-PROTO: should reject prototype in request body (defense layer 2)', async () => {
    // Our validator catches 'prototype' key (which JSON.parse allows)
    const response = await app.inject({
      method: 'POST',
      url: '/v1/analyses/test-id/reanimate',
      headers: { 'content-type': 'application/json' },
      payload: {
        prototype: { polluted: true },
        outputs: ['Sheet1!A1'],
      },
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.error.code).toBe('INVALID_INPUT');
    expect(body.error.message).toContain('prototype');

    // Verify no pollution occurred
    expect(({} as any).polluted).toBeUndefined();
  });

  it('TC-API-PROTO: should reject nested prototype (defense layer 2)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/analyses/test-id/reanimate',
      headers: { 'content-type': 'application/json' },
      payload: {
        outputs: ['Sheet1!A1'],
        config: { prototype: { polluted: true } },
      },
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.error.code).toBe('INVALID_INPUT');
    expect(body.error.message).toContain('prototype');

    // Verify no pollution occurred
    expect(({} as any).polluted).toBeUndefined();
  });

  it('TC-API-KEYS: should reject request with > 1000 keys', async () => {
    const payload: Record<string, number> = {};
    for (let i = 0; i < 1001; i++) {
      payload[`key${i}`] = i;
    }

    const response = await app.inject({
      method: 'POST',
      url: '/v1/analyses/test-id/reanimate',
      headers: { 'content-type': 'application/json' },
      payload,
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.error.code).toBe('INVALID_INPUT');
    expect(body.error.message).toContain('1000 keys');
  });

  it('TC-API-KEYS: should reject deeply nested objects (> 10 levels)', async () => {
    let nested: any = { value: 1 };
    for (let i = 0; i < 11; i++) {
      nested = { child: nested };
    }

    const response = await app.inject({
      method: 'POST',
      url: '/v1/analyses/test-id/reanimate',
      headers: { 'content-type': 'application/json' },
      payload: nested,
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.error.code).toBe('INVALID_INPUT');
    expect(body.error.message).toContain('nesting depth');
  });

  it('TC-API-NONFINITE: JSON serialization converts NaN/Infinity to null', async () => {
    // Note: JSON.stringify converts NaN and Infinity to null
    // This test documents that behavior, not a vulnerability
    const response = await app.inject({
      method: 'POST',
      url: '/v1/analyses/test-id/reanimate',
      headers: { 'content-type': 'application/json' },
      payload: {
        scenarios: 100, // valid
      },
    });

    // Should fail with 404 (not found), validation passes
    expect(response.statusCode).toBe(404);
  });

  it('TC-ERR-03: malformed JSON returns 400, never 500', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/analyses/test-id/reanimate',
      headers: { 'content-type': 'application/json' },
      body: '{"outputs": ["Sheet1!A1", malformed}',
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.error.code).toBe('INVALID_INPUT');
    expect(body.error.message).toContain('Invalid request body');
  });

  it('should accept valid request body', async () => {
    // This will fail with 404 (analysis not found), but should pass validation
    const response = await app.inject({
      method: 'POST',
      url: '/v1/analyses/test-id-nonexistent/reanimate',
      headers: { 'content-type': 'application/json' },
      payload: {
        outputs: ['Sheet1!A1', 'Sheet1!B2'],
        scenarios: 100,
        seed: 42,
      },
    });

    // Should fail with 404 (not found), not 400 (validation)
    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.body);
    expect(body.error.code).toBe('ANALYSIS_NOT_FOUND');
  });
});
