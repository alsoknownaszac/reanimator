/**
 * TC-ZIP-02: Unzip and run tests
 * TC-ZIP-03: Start server and test endpoints
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync, symlinkSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { spawnSync, spawn } from 'child_process';
import JSZip from 'jszip';
import { buildPackage } from '../../../src/domain/report/package.js';

let tempDir: string;
let gold01Bytes: Uint8Array;

beforeAll(async () => {
  // Build GOLD-01 package
  const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
  const result = await buildPackage(bytes, 'GOLD-01-pricing.xlsx', { seed: 42, scenarios: 20 });
  gold01Bytes = result.zip;

  // Create temp dir
  tempDir = mkdtempSync(join(tmpdir(), 'reanimator-test-'));

  // Unzip
  const zip = await JSZip.loadAsync(gold01Bytes);
  for (const [name, file] of Object.entries(zip.files)) {
    if (!file.dir) {
      const content = await file.async('nodebuffer');
      writeFileSync(join(tempDir, name), content);
    }
  }

  // Create node_modules dir and link vitest
  const nmDir = join(tempDir, 'node_modules');
  mkdirSync(nmDir, { recursive: true });
  try {
    symlinkSync(join(process.cwd(), 'node_modules/vitest'), join(nmDir, 'vitest'), 'dir');
  } catch (err) {
    console.warn('Could not symlink vitest:', err);
  }
}, 60000);

afterAll(() => {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('TC-ZIP-02: Unzipped package tests pass', () => {
  it('runs vitest in unzipped package', () => {
    // Run npx vitest run in temp dir
    const result = spawnSync('npx', ['vitest', 'run'], {
      cwd: tempDir,
      encoding: 'utf-8',
      timeout: 30000,
    });

    console.log('TC-ZIP-02 output:', result.stdout);
    if (result.stderr) console.log('stderr:', result.stderr);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('PASS');
  }, 60000);
});

describe('TC-ZIP-03: Unzipped server works', () => {
  it('server responds to /compute and /openapi.json', async () => {
    // Find a random available port
    const port = 30000 + Math.floor(Math.random() * 10000);

    // Start server
    const serverProc = spawn('node', ['--experimental-strip-types', 'server.ts'], {
      cwd: tempDir,
      env: { ...process.env, PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    // Wait for server to start
    await new Promise((resolve) => setTimeout(resolve, 2000));

    try {
      // Test POST /compute
      const computeRes = await fetch(`http://localhost:${port}/compute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pricelist_B2: 10.5,
          pricelist_C2: 0.08,
          pricelist_B3: 25,
          pricelist_C3: 0.08,
          pricelist_B4: 15.75,
          pricelist_C4: 0.08,
          invoice_B2: 3,
          invoice_B3: 2,
          invoice_B4: 1,
        }),
      });

      expect(computeRes.status).toBe(200);
      const outputs = await computeRes.json();

      console.log('TC-ZIP-03 /compute outputs:', outputs);

      expect(outputs.invoice_C6).toBeCloseTo(97.25, 2);
      expect(outputs.invoice_D6).toBeCloseTo(7.78, 2);
      expect(outputs.invoice_E6).toBeCloseTo(105.03, 2);

      // Test GET /openapi.json
      const openapiRes = await fetch(`http://localhost:${port}/openapi.json`);
      expect(openapiRes.status).toBe(200);
      const openapi = await openapiRes.json();

      console.log('TC-ZIP-03 /openapi.json:', JSON.stringify(openapi, null, 2));

      expect(openapi.openapi).toBe('3.1.0');
      expect(openapi.paths['/compute']).toBeDefined();
    } finally {
      // Kill server
      serverProc.kill();
    }
  }, 60000);
});
