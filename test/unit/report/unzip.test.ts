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
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { analyze } from '../../../src/domain/graph/analyze.js';
import { compileWorkbook } from '../../../src/domain/codegen/compiler.js';

let tempDir: string;
let gold01Bytes: Uint8Array;
let inputsMap: Record<string, unknown> = {};
let outputIds: string[] = [];

beforeAll(async () => {
  // Build GOLD-01 package
  const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
  const result = await buildPackage(bytes, 'GOLD-01-pricing.xlsx', { seed: 42, scenarios: 20 });
  gold01Bytes = result.zip;

  // Also get the IR to know the input/output IDs
  const workbook = parseWorkbook(bytes);
  const graph = buildGraph(workbook);
  const analysisResult = analyze(workbook);
  const ir = compileWorkbook(workbook, graph, analysisResult, 'GOLD-01-pricing.xlsx', bytes);

  // Build inputs map from workbook values
  for (const input of ir.inputs) {
    const [sheetName, cellRef] = input.ref.split('!');
    const sheet = workbook.sheets.get(sheetName!);
    if (sheet) {
      const cell = sheet.cells.get(cellRef!);
      inputsMap[input.id] = cell?.value ?? null;
    }
  }

  outputIds = ir.outputs.map((o) => o.id);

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
    expect(result.stdout).toContain('passed');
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

    let serverOutput = '';
    serverProc.stdout?.on('data', (data) => {
      serverOutput += data.toString();
    });
    serverProc.stderr?.on('data', (data) => {
      serverOutput += data.toString();
    });

    try {
      // Poll for readiness (GET /openapi.json up to 5s)
      let ready = false;
      const maxAttempts = 50;
      for (let i = 0; i < maxAttempts; i++) {
        try {
          const res = await fetch(`http://localhost:${port}/openapi.json`);
          if (res.status === 200) {
            ready = true;
            break;
          }
        } catch (err) {
          // Not ready yet
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      expect(ready).toBe(true);

      // Test GET /openapi.json
      const openapiRes = await fetch(`http://localhost:${port}/openapi.json`);
      expect(openapiRes.status).toBe(200);
      const openapi = await openapiRes.json();
      expect(openapi.openapi).toBe('3.1.0');
      expect(openapi.paths['/compute']).toBeDefined();

      // Test POST /compute with dynamically determined inputs
      const computeRes = await fetch(`http://localhost:${port}/compute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inputsMap),
      });

      expect(computeRes.status).toBe(200);
      const outputs = await computeRes.json();

      // Assert outputs exist and are numbers (we can't hardcode the keys anymore)
      expect(Object.keys(outputs).length).toBeGreaterThan(0);

      // Check that the first output is a number and roughly matches expected (97.25 for subtotal)
      const firstOutputId = outputIds[0]!;
      expect(typeof outputs[firstOutputId]).toBe('number');
      // The sum of products should be around 97.25 for GOLD-01
      expect(Math.abs(outputs[firstOutputId] - 97.25)).toBeLessThan(0.01);

      // Test POST with invalid JSON (should return 400)
      const badRes = await fetch(`http://localhost:${port}/compute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'not valid json',
      });

      expect(badRes.status).toBe(400);

      console.log('TC-ZIP-03 passed. Server output:', serverOutput);
    } finally {
      // Kill server
      serverProc.kill('SIGTERM');
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (!serverProc.killed) {
        serverProc.kill('SIGKILL');
      }
    }
  }, 60000);
});

describe('TC-ZIP-04: downloaded server fills missing inputs with the workbook values', () => {
  it('partial input uses defaults; unknown input names are rejected', async () => {
    const port = 40000 + Math.floor(Math.random() * 10000);
    const serverProc = spawn('node', ['--experimental-strip-types', 'server.ts'], {
      cwd: tempDir,
      env: { ...process.env, PORT: String(port) },
      stdio: 'ignore',
    });
    try {
      let ready = false;
      for (let i = 0; i < 50 && !ready; i++) {
        try {
          ready = (await fetch(`http://localhost:${port}/openapi.json`)).ok;
        } catch {
          await new Promise((r) => setTimeout(r, 100));
        }
      }
      expect(ready).toBe(true);
      const post = (body: unknown) =>
        fetch(`http://localhost:${port}/compute`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });

      const empty = await post({});
      expect(empty.status).toBe(200);
      expect((await empty.json()).grand_total_subtotal).toBe(97.25);

      const partial = await post({ widget_quantity: 4 });
      expect(partial.status).toBe(200);
      expect((await partial.json()).grand_total_subtotal).toBeCloseTo(107.75, 9);

      const unknown = await post({ widget_qty: 4 });
      expect(unknown.status).toBe(400);
      expect((await unknown.json()).error).toContain('widget_qty');

      const spec = await (await fetch(`http://localhost:${port}/openapi.json`)).json();
      const schema = spec.paths['/compute'].post.requestBody.content['application/json'].schema;
      expect(schema.required).toEqual([]);
      expect(schema.properties.widget_quantity.default).toBe(3);
    } finally {
      serverProc.kill('SIGKILL');
    }
  }, 60000);
});
