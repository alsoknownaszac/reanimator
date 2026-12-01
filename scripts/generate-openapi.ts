/**
 * Generate OpenAPI spec from Fastify schemas and write to docs/openapi.json
 */
import { writeFileSync } from 'node:fs';
import { configureApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

const env = loadEnv();
const app = await configureApp(env);

await app.ready();

const spec = app.swagger();
writeFileSync('docs/openapi.json', JSON.stringify(spec, null, 2) + '\n');

console.log('✓ Generated docs/openapi.json');

await app.close();
process.exit(0);
