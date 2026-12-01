/**
 * Generate OpenAPI spec from Fastify schemas and write to docs/openapi.json
 */
import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { configureApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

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

const env = loadEnv();
const app = await configureApp(env);

await app.ready();

const spec = app.swagger();
const cleaned = stripNonDeterministicFields(spec);
const sorted = sortObjectKeys(cleaned);

writeFileSync('docs/openapi.json', JSON.stringify(sorted, null, 2) + '\n');

// Format with Prettier to ensure consistent formatting
execSync('npx prettier --write docs/openapi.json', { stdio: 'inherit' });

console.log('✓ Generated docs/openapi.json');

await app.close();
process.exit(0);
