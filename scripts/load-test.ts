/**
 * Load test script for Reanimator
 * Usage: npm run load -- <baseUrl> --users N
 *
 * Each virtual user:
 * 1. Generates a unique GOLD-01 variant (different input values)
 * 2. Uploads and analyzes it
 * 3. Reanimates it
 * 4. Calls compute 3 times
 *
 * Reports per-endpoint latency (p50, p95, max), error counts, wall time, peak RSS, /health/live latency
 */
import * as XLSX from 'xlsx';
import { readFileSync } from 'fs';
import { uploadWorkbook } from './lib/upload.js';

interface Stats {
  count: number;
  success: number;
  errors: Map<string, number>; // error code → count
  latencies: number[];
  busy: number; // Count of 503 BUSY responses (graceful)
}

interface LoadTestConfig {
  baseUrl: string;
  numUsers: number;
}

function parseArgs(): LoadTestConfig {
  const args = process.argv.slice(2);
  const baseUrl = args[0] || 'http://localhost:3000';
  const usersIndex = args.indexOf('--users');
  const numUsers = usersIndex >= 0 ? parseInt(args[usersIndex + 1] ?? '1') : 1;

  return { baseUrl, numUsers };
}

function generateUniqueGold01(userId: number): Buffer {
  // Read GOLD-01, modify input cells to make it unique
  const originalFile = readFileSync('demo/GOLD-01-pricing.xlsx');
  const wb = XLSX.read(originalFile);

  const priceList = wb.Sheets['PriceList'];
  if (!priceList) throw new Error('PriceList sheet not found');

  // Modify prices to make it unique
  const basePrices = [100, 200, 300];
  for (let i = 0; i < 3; i++) {
    const row = 2 + i;
    const cellRef = `B${row}`;
    if (priceList[cellRef]) {
      priceList[cellRef].v = basePrices[i]! + userId * 10 + i;
    }
  }

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

async function uploadAnalyze(
  baseUrl: string,
  fileBytes: Buffer,
): Promise<{ id: string; latency: number; status: number; inputs: any[] }> {
  const start = Date.now();
  const { id, status, body } = await uploadWorkbook(baseUrl, fileBytes, 'gold-variant.xlsx');
  const latency = Date.now() - start;

  if (status !== 201) {
    const error: any = new Error(`Upload failed: ${status} ${JSON.stringify(body)}`);
    error.status = status;
    error.code = body?.error?.code;
    error.body = body;
    throw error;
  }

  return { id, latency, status, inputs: body.inputs || [] };
}

async function reanimate(
  baseUrl: string,
  id: string,
): Promise<{ latency: number; status: number }> {
  const start = Date.now();
  const response = await fetch(`${baseUrl}/v1/analyses/${id}/reanimate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenarios: 20 }),
  });
  const latency = Date.now() - start;

  if (response.ok) {
    await response.json();
    return { latency, status: response.status };
  } else {
    const errorData = await response.json().catch(() => ({}));
    const error: any = new Error(`Reanimate failed: ${response.status}`);
    error.status = response.status;
    error.code = (errorData as any).error?.code;
    throw error;
  }
}

async function compute(
  baseUrl: string,
  id: string,
  inputs: Record<string, unknown>,
): Promise<{ latency: number; status: number }> {
  const start = Date.now();
  const response = await fetch(`${baseUrl}/v1/analyses/${id}/compute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inputs }),
  });
  const latency = Date.now() - start;

  if (response.ok) {
    await response.json();
    return { latency, status: response.status };
  } else {
    throw new Error(`Compute failed: ${response.status} ${await response.text()}`);
  }
}

async function healthLive(baseUrl: string): Promise<number> {
  const start = Date.now();
  await fetch(`${baseUrl}/health/live`);
  return Date.now() - start;
}

async function getMemory(baseUrl: string): Promise<number | null> {
  try {
    const response = await fetch(`${baseUrl}/health/ready`);
    if (response.ok) {
      const data: any = await response.json();
      return data.memory?.rss || null;
    }
  } catch {}
  return null;
}

function percentile(arr: number[], p: number): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const index = Math.ceil(sorted.length * p) - 1;
  return sorted[Math.max(0, index)]!;
}

function formatStats(label: string, stats: Stats): string[] {
  const p50 = percentile(stats.latencies, 0.5);
  const p95 = percentile(stats.latencies, 0.95);
  const max = stats.latencies.length > 0 ? Math.max(...stats.latencies) : 0;

  const lines = [
    `${label}:`,
    `  Count: ${stats.count}`,
    `  Success: ${stats.success}`,
    `  Errors: ${
      Array.from(stats.errors.entries())
        .map(([code, count]) => `${code}=${count}`)
        .join(', ') || 'none'
    }`,
    `  Busy (503): ${stats.busy} (graceful)`,
    `  Latency: p50=${p50}ms, p95=${p95}ms, max=${max}ms`,
  ];
  return lines;
}

async function runUser(
  config: LoadTestConfig,
  userId: number,
  stats: { upload: Stats; reanimate: Stats; compute: Stats },
  isFirstUser: boolean = false,
): Promise<void> {
  try {
    // Generate unique variant
    const fileBytes = generateUniqueGold01(userId);

    // Upload + analyze
    stats.upload.count++;
    const uploadStart = Date.now();
    try {
      const { id, latency, inputs } = await uploadAnalyze(config.baseUrl, fileBytes);
      stats.upload.success++;
      stats.upload.latencies.push(latency);

      // Reanimate
      stats.reanimate.count++;
      const reanimateStart = Date.now();
      try {
        const { latency: reanimateLatency } = await reanimate(config.baseUrl, id);
        stats.reanimate.success++;
        stats.reanimate.latencies.push(reanimateLatency);

        // Build inputs object from analysis
        const computeInputs: Record<string, unknown> = {};
        for (const input of inputs) {
          if (input.id) {
            computeInputs[input.id] = input.value;
          }
        }

        // Compute 3 times
        for (let i = 0; i < 3; i++) {
          stats.compute.count++;
          const computeStart = Date.now();
          try {
            const { latency: computeLatency } = await compute(config.baseUrl, id, computeInputs);
            stats.compute.success++;
            stats.compute.latencies.push(computeLatency);
          } catch (err: any) {
            const latency = Date.now() - computeStart;
            stats.compute.latencies.push(latency);
            const code = err.code || err.message || 'UNKNOWN';
            stats.compute.errors.set(code, (stats.compute.errors.get(code) || 0) + 1);
            if (isFirstUser) {
              throw err;
            }
          }
        }
      } catch (err: any) {
        const latency = Date.now() - reanimateStart;
        stats.reanimate.latencies.push(latency);
        const code = err.code || err.message || 'UNKNOWN';
        if (err.status === 503 && code === 'BUSY') {
          stats.reanimate.busy++;
        }
        stats.reanimate.errors.set(code, (stats.reanimate.errors.get(code) || 0) + 1);
        if (isFirstUser) {
          throw err;
        }
      }
    } catch (err: any) {
      const latency = Date.now() - uploadStart;
      stats.upload.latencies.push(latency);
      const code = err.code || err.body?.error?.code || err.message || 'UNKNOWN';
      if (err.status === 503 && code === 'BUSY') {
        stats.upload.busy++;
      }
      stats.upload.errors.set(code, (stats.upload.errors.get(code) || 0) + 1);
      if (isFirstUser) {
        console.error('\n❌ FIRST USER UPLOAD FAILED:');
        console.error(`Status: ${err.status || 'unknown'}`);
        console.error(`Response:`, err.body || err.message);
        process.exit(1);
      }
    }
  } catch (err) {
    console.error(`User ${userId} failed:`, err);
    if (isFirstUser) {
      process.exit(1);
    }
  }
}

async function main() {
  const config = parseArgs();

  console.log(`\n=== Reanimator Load Test ===`);
  console.log(`Base URL: ${config.baseUrl}`);
  console.log(`Virtual users: ${config.numUsers}`);
  console.log(`Starting...\n`);

  const stats = {
    upload: { count: 0, success: 0, errors: new Map(), latencies: [], busy: 0 } as Stats,
    reanimate: { count: 0, success: 0, errors: new Map(), latencies: [], busy: 0 } as Stats,
    compute: { count: 0, success: 0, errors: new Map(), latencies: [], busy: 0 } as Stats,
  };

  const healthLatencies: number[] = [];
  let peakMemory = 0;

  // Sample /health/live every 500ms during test
  const healthInterval = setInterval(async () => {
    const latency = await healthLive(config.baseUrl);
    healthLatencies.push(latency);
    const mem = await getMemory(config.baseUrl);
    if (mem) peakMemory = Math.max(peakMemory, mem);
  }, 500);

  const wallStart = Date.now();

  // Run all users concurrently
  const userPromises = Array.from({ length: config.numUsers }, (_, i) =>
    runUser(config, i, stats, i === 0),
  );
  await Promise.all(userPromises);

  const wallTime = Date.now() - wallStart;
  clearInterval(healthInterval);

  // Final memory reading
  const finalMemory = await getMemory(config.baseUrl);
  if (finalMemory) peakMemory = Math.max(peakMemory, finalMemory);

  // Report
  console.log(
    `\n=== Results (${config.numUsers} users, ${(wallTime / 1000).toFixed(1)}s wall time) ===\n`,
  );

  formatStats('Upload + Analyze', stats.upload).forEach((line) => console.log(line));
  console.log();
  formatStats('Reanimate', stats.reanimate).forEach((line) => console.log(line));
  console.log();
  formatStats('Compute', stats.compute).forEach((line) => console.log(line));
  console.log();

  console.log(`/health/live during test:`);
  console.log(`  Samples: ${healthLatencies.length}`);
  console.log(`  Max: ${healthLatencies.length > 0 ? Math.max(...healthLatencies) : 0}ms`);
  console.log(`  p95: ${percentile(healthLatencies, 0.95)}ms`);

  if (peakMemory > 0) {
    console.log(`\nPeak server RSS: ${(peakMemory / 1024 / 1024).toFixed(1)} MB`);
  }

  console.log();
}

main().catch(console.error);
