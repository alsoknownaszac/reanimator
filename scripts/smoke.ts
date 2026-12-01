/**
 * Smoke test script
 * Usage: npm run smoke -- <baseUrl>
 */
import { readFileSync } from 'fs';
import FormData from 'form-data';

const baseUrl = process.argv[2] || 'http://localhost:3000';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

function pass(name: string) {
  results.push({ name, passed: true });
  console.log(`✓ ${name}`);
}

function fail(name: string, error: string) {
  results.push({ name, passed: false, error });
  console.log(`✗ ${name}: ${error}`);
}

async function runTests() {
  console.log(`Running smoke tests against ${baseUrl}\n`);

  // Test 1: GET /health/live
  try {
    const res = await fetch(`${baseUrl}/health/live`);
    if (res.ok) {
      pass('GET /health/live');
    } else {
      fail('GET /health/live', `HTTP ${res.status}`);
    }
  } catch (err) {
    fail('GET /health/live', err instanceof Error ? err.message : String(err));
  }

  // Test 2: Upload GOLD-01
  let analysisId: string | null = null;
  try {
    const fileBytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const form = new FormData();
    form.append('file', fileBytes, 'GOLD-01-pricing.xlsx');

    const res = await fetch(`${baseUrl}/v1/analyses`, {
      method: 'POST',
      body: form as any,
      headers: form.getHeaders(),
    });

    if (res.ok) {
      const analysis = await res.json();
      analysisId = analysis.id;
      pass(`Upload GOLD-01 (ID: ${analysisId.substring(0, 12)}...)`);
    } else {
      fail('Upload GOLD-01', `HTTP ${res.status}`);
      return; // Can't continue without upload
    }
  } catch (err) {
    fail('Upload GOLD-01', err instanceof Error ? err.message : String(err));
    return;
  }

  // Test 3: Reanimate
  try {
    const res = await fetch(`${baseUrl}/v1/analyses/${analysisId}/reanimate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenarios: 20 }),
    });

    if (res.ok) {
      const result = await res.json();
      const reproduced = result.proof?.reproduced?.cells || 0;
      const total = result.proof?.reproduced?.of || 0;
      if (reproduced === 12 && total === 12) {
        pass(`Reanimate (reproduced ${reproduced} of ${total})`);
      } else {
        fail('Reanimate', `Expected 12 of 12, got ${reproduced} of ${total}`);
      }
    } else {
      fail('Reanimate', `HTTP ${res.status}`);
    }
  } catch (err) {
    fail('Reanimate', err instanceof Error ? err.message : String(err));
  }

  // Test 4: Download
  try {
    const res = await fetch(`${baseUrl}/v1/analyses/${analysisId}/download`);

    if (res.ok) {
      const blob = await res.arrayBuffer();
      if (blob.byteLength > 0) {
        pass(`Download (${(blob.byteLength / 1024).toFixed(1)} KB)`);
      } else {
        fail('Download', 'Empty zip file');
      }
    } else {
      fail('Download', `HTTP ${res.status}`);
    }
  } catch (err) {
    fail('Download', err instanceof Error ? err.message : String(err));
  }

  // Test 5: Compute with changed input
  try {
    const res = await fetch(`${baseUrl}/v1/analyses/${analysisId}/compute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inputs: {
          invoice_b2: 10, // Changed from 3
        },
      }),
    });

    if (res.ok) {
      const result = await res.json();
      const invoice_c6 = result.outputs?.invoice_c6;
      // With invoice_b2=10 instead of 3, invoice_C6 should be different from cached 97.25
      if (typeof invoice_c6 === 'number' && Math.abs(invoice_c6 - 97.25) > 1) {
        pass(`Compute with invoice_b2=10 (invoice_c6 changed to ${invoice_c6.toFixed(2)})`);
      } else {
        fail('Compute', `Expected invoice_c6 to change from 97.25, got ${invoice_c6}`);
      }
    } else {
      const error = await res.json();
      fail('Compute', `HTTP ${res.status}: ${error.error?.message || 'Unknown error'}`);
    }
  } catch (err) {
    fail('Compute', err instanceof Error ? err.message : String(err));
  }

  // Test 6: GET / returns HTML
  try {
    const res = await fetch(`${baseUrl}/`);
    if (res.ok) {
      const text = await res.text();
      if (text.includes('<html') || text.includes('Reanimator')) {
        pass('GET / returns HTML');
      } else {
        fail('GET /', 'Response does not look like HTML');
      }
    } else {
      fail('GET /', `HTTP ${res.status}`);
    }
  } catch (err) {
    fail('GET /', err instanceof Error ? err.message : String(err));
  }

  // Summary
  console.log('\n' + '='.repeat(60));
  const passed = results.filter((r) => r.passed).length;
  const total = results.length;

  if (passed === total) {
    console.log(`✓ PASS: All ${total} tests passed`);
    process.exit(0);
  } else {
    console.log(`✗ FAIL: ${passed}/${total} tests passed`);
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
