/**
 * Check if docs/openapi.json matches the current Fastify schemas
 * Exits 1 if drift detected
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { configureApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

const env = loadEnv();
const app = await configureApp(env);

await app.ready();

const currentSpec = JSON.stringify(app.swagger(), null, 2) + '\n';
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
