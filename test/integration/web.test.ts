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
    expect(res.text).toContain(
      'Turn your spreadsheet into owned, documented API code, with proof it matches Excel.',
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

  it('should have strict CSP allowing only Google Fonts', async () => {
    const res = await request.get('/');
    expect(res.status).toBe(200);

    const csp = res.headers['content-security-policy'];
    expect(csp).toBeDefined();

    // Helmet's CSP should not allow external sources except Google Fonts
    expect(csp).not.toContain('cdn');
    expect(csp).not.toContain('http://');
    // Google Fonts is allowed
    expect(csp).toContain('https://fonts.googleapis.com');
    expect(csp).toContain('https://fonts.gstatic.com');
    // No other https sources
    const httpsMatches = csp.match(/https:\/\/[^\s;']+/g) || [];
    const allowedDomains = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];
    for (const match of httpsMatches) {
      expect(allowedDomains).toContain(match);
    }
  });
});
