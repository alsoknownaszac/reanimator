/**
 * Check if docs/openapi.json matches the current Fastify schemas
 * Exits 1 if drift detected
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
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
const currentSpec = JSON.stringify(sorted, null, 2) + '\n';

const committedSpec = readFileSync('docs/openapi.json', 'utf-8');

const currentHash = createHash('sha256').update(currentSpec).digest('hex');
const committedHash = createHash('sha256').update(committedSpec).digest('hex');

await app.close();

if (currentHash !== committedHash) {
  console.error('✗ OpenAPI spec has drifted from committed version');
  console.error('  Run: npm run openapi:write');
  process.exit(1);
}

console.log('✓ OpenAPI spec matches committed version');
process.exit(0);
