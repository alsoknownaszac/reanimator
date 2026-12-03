/**
 * TC-WEB-01: Web UI integration tests
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import supertest from 'supertest';

// Set test environment BEFORE any imports that call loadEnv()
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.LOG_LEVEL = 'error';

import { configureApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';

describe('TC-WEB-01: Web UI', () => {
  let app: Awaited<ReturnType<typeof configureApp>>;
  let request: ReturnType<typeof supertest>;

  beforeAll(async () => {
    const env = loadEnv();
    app = await configureApp(env);
    await app.ready();
    request = supertest(app.server);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('should serve index.html with the exact headline', async () => {
    const res = await request.get('/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    // Owner decision 2026-12-03: new one-liner (docs/plan.md §10)
    const text = res.text.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    expect(text).toContain(
      'Turn the spreadsheet your business runs on into working software, and see that the numbers still match.',
    );
  });

  it('should serve sample files from /samples/', async () => {
    const res = await request.get('/samples/GOLD-01-pricing.xlsx');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application/);
  });

  it('should serve app.js', async () => {
    const res = await request.get('/app.js');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
  });

  it('TC-WEB-02: serves the zip library from our own origin (code preview needs it under CSP)', async () => {
    const res = await request.get('/vendor/jszip.min.js');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
  });

  it('TC-WEB-03: pages load no scripts from other origins (CSP would block them)', async () => {
    for (const page of ['/', '/app', '/guide', '/privacy', '/terms']) {
      const res = await request.get(page);
      const externalScripts = res.text.match(/<script[^>]+src="https?:\/\/[^"]+"/g) ?? [];
      expect(externalScripts, page).toEqual([]);
    }
  });

  it('should have a strict CSP that allows no third-party origins (fonts are self-hosted)', async () => {
    const res = await request.get('/');
    expect(res.status).toBe(200);

    const csp = res.headers['content-security-policy'];
    expect(csp).toBeDefined();
    expect(csp).not.toContain('cdn');
    expect(csp).not.toMatch(/https?:\/\//);
    expect(csp).toContain("font-src 'self'");
  });
});
