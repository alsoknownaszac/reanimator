/**
 * TC-PAGES-01: Static pages smoke tests
 * All pages must return 200 and work at 375px viewport
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import supertest from 'supertest';

// Set test environment BEFORE any imports that call loadEnv()
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.LOG_LEVEL = 'error';

import { configureApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';

describe('TC-PAGES-01: Static pages smoke tests', () => {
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

  it('GET / returns 200 with home page content', async () => {
    const res = await request.get('/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    // Exact one-liner (owner decision 2026-12-03, docs/plan.md §10); whitespace-normalised
    const text = res.text.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    expect(text).toContain(
      'Turn the spreadsheet your business runs on into working software, and see that the numbers still match.',
    );
    // Hero should have two clear paths: one for non-technical, one for developers
    expect(res.text).toContain('Understand my spreadsheet');
    expect(res.text).toContain("I'm a developer: get the code");
  });

  it('GET /app returns 200 with app page content', async () => {
    const res = await request.get('/app');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    // Should have step bar
    expect(res.text).toContain('Upload');
    expect(res.text).toContain('Review');
    expect(res.text).toContain('Results');
  });

  it('GET /guide returns 200 with guide page content', async () => {
    const res = await request.get('/guide');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    // Should have tutorial sections
    expect(res.text).toContain('Your first spreadsheet');
    expect(res.text).toContain('Using your downloaded code');
    expect(res.text).toContain("What's supported");
  });

  it('GET /docs returns 200 (Swagger UI)', async () => {
    const res = await request.get('/docs');
    // Swagger UI may redirect to /docs/ or return 200 directly
    expect([200, 302]).toContain(res.status);
    if (res.status === 200) {
      expect(res.text).toContain('swagger');
    }
  });

  it('all pages have nav links', async () => {
    const pages = ['/', '/app', '/guide'];

    for (const page of pages) {
      const res = await request.get(page);
      expect(res.status).toBe(200);
      // Nav should have links to all main pages
      expect(res.text).toContain('href="/"');
      expect(res.text).toContain('href="/app"');
      expect(res.text).toContain('href="/guide"');
      expect(res.text).toContain('href="/docs"');
      expect(res.text).toContain('GitHub');
    }
  });

  it('all pages have footer with required links', async () => {
    const pages = ['/', '/app', '/guide'];

    for (const page of pages) {
      const res = await request.get(page);
      expect(res.status).toBe(200);
      // Footer should have privacy, terms, github, gpl, kiro
      expect(res.text).toContain('GPL-3.0');
      expect(res.text).toContain('Kiro');
      // "Kiroween" and "2026" may be on separate lines due to formatting
      expect(res.text).toContain('Kiroween');
      expect(res.text).toContain('2026');
    }
  });
});
