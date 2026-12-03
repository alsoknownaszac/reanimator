/**
 * TC-SITE-01..07: the website shell. Self-hosted fonts, strict CSP with no inline
 * scripts, server-provided config, and real 404s (HTML for people, envelope for the API).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import supertest from 'supertest';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'error';

import { configureApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';

const PAGES = ['/', '/app', '/guide', '/privacy', '/terms'];

describe('TC-SITE: website shell', () => {
  let app: Awaited<ReturnType<typeof configureApp>>;
  let request: ReturnType<typeof supertest>;

  beforeAll(async () => {
    app = await configureApp(loadEnv());
    await app.ready();
    request = supertest(app.server);
  });
  afterAll(async () => {
    await app.close();
  });

  it('TC-SITE-01: fonts are served from our own origin', async () => {
    for (const f of [
      'inter-latin-400-normal.woff2',
      'inter-latin-600-normal.woff2',
      'space-grotesk-latin-600-normal.woff2',
    ]) {
      const res = await request.get(`/fonts/${f}`);
      expect(res.status, f).toBe(200);
      expect(res.headers['content-type']).toMatch(/font\/woff2/);
    }
    expect((await request.get('/fonts/../package.json')).status).not.toBe(200);
  });

  it('TC-SITE-02: CSP allows no third-party origins and no inline scripts', async () => {
    const csp = (await request.get('/')).headers['content-security-policy'] as string;
    expect(csp).not.toMatch(/https?:\/\//);
    const scriptSrc = csp.split(';').find((d) => d.trim().startsWith('script-src')) ?? '';
    expect(scriptSrc).not.toContain('unsafe-inline');
    expect(scriptSrc).toContain("'self'");
  });

  it('TC-SITE-03: pages contain no inline scripts and no third-party resources', async () => {
    for (const page of PAGES) {
      const html = (await request.get(page)).text;
      expect(html.match(/<script(?![^>]*\ssrc=)[^>]*>/g) ?? [], page).toEqual([]);
      expect(
        html.match(/(src|href)="https?:\/\/(?!github\.com|kiro\.dev)[^"]+"/g) ?? [],
        page,
      ).toEqual([]);
    }
  });

  it('TC-SITE-04: /site-config.js reports no waitlist when WAITLIST_URL is unset', async () => {
    const res = await request.get('/site-config.js');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
    const config = JSON.parse(
      res.text.replace(/^window\.REANIMATOR_CONFIG = /, '').replace(/;\n$/, ''),
    );
    expect(config.waitlistUrl).toBeNull();
    expect(Object.keys(config.limits).sort()).toEqual([
      'maxFilledCells',
      'maxFormulaCells',
      'maxSheets',
      'maxUploadMb',
    ]);
  });

  it('TC-SITE-05: unknown page paths get the HTML 404 page', async () => {
    const res = await request.get('/no-such-page').set('accept', 'text/html');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('Page not found');
  });

  it('TC-SITE-06: unknown API paths get the error envelope', async () => {
    const res = await request.get('/v1/no-such-thing').set('accept', 'application/json');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.requestId).toBeTruthy();
  });

  it('TC-SITE-07: every page shares the header and footer', async () => {
    for (const page of PAGES) {
      const html = (await request.get(page)).text;
      expect(html, page).toContain('class="site-header"');
      expect(html, page).toContain('class="site-footer"');
      expect(html, page).toContain('Built with Kiro for Kiroween 2026');
    }
  });
});

describe('TC-SITE-08: waitlist URL comes from the environment', () => {
  it('is injected JSON-escaped when WAITLIST_URL is set', async () => {
    process.env.WAITLIST_URL = 'https://example.com/form?a=1&b="x"';
    const app = await configureApp(loadEnv());
    await app.ready();
    const res = await app.inject({ url: '/site-config.js' });
    expect(res.body).toContain('"waitlistUrl":"https://example.com/form?a=1&b=\\"x\\""');
    await app.close();
    delete process.env.WAITLIST_URL;
  });
});

describe('TC-GUIDE-01: the guide lists exactly the supported functions', () => {
  it('every function in SUPPORTED_FUNCTIONS appears, and the count is right', async () => {
    const { SUPPORTED_FUNCTIONS } = await import('../../src/domain/supported-functions.js');
    const { readFileSync } = await import('node:fs');
    const html = readFileSync('web/guide.html', 'utf-8');
    const listed = [
      ...html.matchAll(/<code class="function-chip">\s*([A-Z0-9.]+)\s*<\/code\s*>/g),
    ].map((m) => m[1]);
    expect([...listed].sort()).toEqual([...SUPPORTED_FUNCTIONS].sort());
    expect(html.replace(/\s+/g, ' ')).toContain(`${SUPPORTED_FUNCTIONS.length} Excel functions`);
  });
});

describe('TC-SITE-09: the API docs page shares the site header and footer', () => {
  it('/docs loads the site chrome script and stylesheet', async () => {
    const app = await configureApp(loadEnv());
    await app.ready();
    const html = (await app.inject({ url: '/docs' })).body;
    expect(html).toContain('/docs/static/theme/site-chrome.js');
    expect(html).toContain('/docs/static/theme/site-chrome.css');
    expect(html).toContain('<title>API reference · Reanimator</title>');
    const js = (await app.inject({ url: '/docs/static/theme/site-chrome.js' })).body;
    expect(js).toContain('site-header');
    expect(js).toContain('Built with Kiro for Kiroween 2026');
    await app.close();
  });
});
