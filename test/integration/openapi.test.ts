/**
 * TC-OPENAPI-01: OpenAPI drift detection
 * Tests that docs/openapi.json matches the current Fastify schemas
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';

// Set test environment BEFORE any imports that call loadEnv()
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.LOG_LEVEL = 'error';

import { configureApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';

function sortObjectKeys(obj: any): any {
  if (Array.isArray(obj)) {
    return obj.map(sortObjectKeys);
  }
  if (obj !== null && typeof obj === 'object') {
    const sorted: Record<string, any> = {};
    const keys = Object.keys(obj).sort();
    for (const key of keys) {
      sorted[key] = sortObjectKeys(obj[key]);
    }
    return sorted;
  }
  return obj;
}

function stripNonDeterministicFields(spec: any): any {
  const cleaned = { ...spec };

  // Remove version-build timestamp if present
  if (cleaned.info) {
    delete cleaned.info.version;
  }

  return cleaned;
}

describe('TC-OPENAPI-01: OpenAPI drift detection', () => {
  let app: Awaited<ReturnType<typeof configureApp>>;

  beforeAll(async () => {
    const env = loadEnv();
    app = await configureApp(env);
    await app.ready();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it(
    'should fail when docs/openapi.json differs from generated spec',
    async () => {
      const spec = app.swagger();
      const cleaned = stripNonDeterministicFields(spec);
      const sorted = sortObjectKeys(cleaned);
      const currentSpec = JSON.stringify(sorted, null, 2) + '\n';

      // Write to temp file in repo (so .prettierrc applies) and format with Prettier
      const tempPath = '.openapi-test-temp.json';
      writeFileSync(tempPath, currentSpec);
      execSync(`npx prettier --write ${tempPath}`, { stdio: 'ignore' });
      const formattedCurrentSpec = readFileSync(tempPath, 'utf-8');
      execSync(`rm ${tempPath}`, { stdio: 'ignore' });

      const committedSpec = readFileSync('docs/openapi.json', 'utf-8');

      const currentHash = createHash('sha256').update(formattedCurrentSpec).digest('hex');
      const committedHash = createHash('sha256').update(committedSpec).digest('hex');

      expect(currentHash).toBe(committedHash);
    },
    10000,
  ); // 10s timeout for Prettier execution
});
