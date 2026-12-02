/**
 * Smoke test script
 * Usage: npm run smoke -- <baseUrl>
 */
import { readFileSync } from 'fs';
import { uploadWorkbook } from './lib/upload.js';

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
    const { id, status } = await uploadWorkbook(baseUrl, fileBytes, 'GOLD-01-pricing.xlsx');

    if (status === 201) {
      analysisId = id;
      pass(`Upload GOLD-01 (ID: ${analysisId.substring(0, 12)}...)`);
    } else {
      fail('Upload GOLD-01', `HTTP ${status}`);
      return; // Can't continue without upload
    }
  } catch (err) {
    fail('Upload GOLD-01', err instanceof Error ? err.message : String(err));
    return;
  }

  // Test 3: Reanimate
  let inputIds: string[] = [];
  let outputIds: string[] = [];
  let scenarioAgreement: number | null = null;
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

        // Extract scenario agreement for Test 3a
        const cellsChecked = result.proof?.scenario?.cellsChecked || 0;
        const cellsAgreed = result.proof?.scenario?.cellsAgreed || 0;
        if (cellsChecked > 0) {
          scenarioAgreement = cellsAgreed / cellsChecked;
        }

        // After reanimate succeeds, fetch the analysis to get inputs/outputs
        const analysisRes = await fetch(`${baseUrl}/v1/analyses/${analysisId}`);
        if (analysisRes.ok) {
          const analysis = await analysisRes.json();
          inputIds = (analysis.inputs || []).map((inp: { id: string }) => inp.id);
          outputIds = (analysis.outputs || []).map((out: { id: string }) => out.id);
        }
      } else {
        fail('Reanimate', `Expected 12 of 12, got ${reproduced} of ${total}`);
      }
    } else {
      fail('Reanimate', `HTTP ${res.status}`);
      return;
    }
  } catch (err) {
    fail('Reanimate', err instanceof Error ? err.message : String(err));
    return;
  }

  // Test 3a: Scenario agreement (GOLD-01 health check)
  if (scenarioAgreement !== null) {
    const MIN_AGREEMENT = 0.95; // Last-good level from ddbdca1 and earlier
    const pct = (scenarioAgreement * 100).toFixed(1);
    if (scenarioAgreement >= MIN_AGREEMENT) {
      pass(`Scenario agreement (${pct}% >= 95%)`);
    } else {
      fail('Scenario agreement', `${pct}% < 95% (regression detected)`);
    }
  } else {
    fail('Scenario agreement', 'No scenario data in reanimate response');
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

  // Test 5: Compute with empty inputs (baseline)
  if (inputIds.length === 0 || outputIds.length === 0) {
    fail('Compute with {}', 'No inputs/outputs found in analysis');
  } else {
    try {
      const res = await fetch(`${baseUrl}/v1/analyses/${analysisId}/compute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inputs: {} }),
      });

      if (res.ok) {
        const result = await res.json();
        // Use the first output ID we found
        const firstOutputId = outputIds[0]!;
        const outputValue = result.outputs?.[firstOutputId];
        if (outputValue !== undefined) {
          pass(
            `Compute with {} (${firstOutputId} = ${typeof outputValue === 'number' ? outputValue.toFixed(2) : outputValue})`,
          );
        } else {
          fail(
            'Compute with {}',
            `Expected ${firstOutputId} in outputs, got ${JSON.stringify(result.outputs)}`,
          );
        }
      } else {
        const error = await res.json();
        fail('Compute with {}', `HTTP ${res.status}: ${error.error?.message || 'Unknown error'}`);
      }
    } catch (err) {
      fail('Compute with {}', err instanceof Error ? err.message : String(err));
    }
  }

  // Test 6: Compute with changed input
  if (inputIds.length > 0) {
    try {
      const firstInputId = inputIds[0]!;
      const inputOverrides: Record<string, number> = {};
      inputOverrides[firstInputId] = 999; // Large change to ensure it propagates

      const res = await fetch(`${baseUrl}/v1/analyses/${analysisId}/compute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inputs: inputOverrides,
        }),
      });

      if (res.ok) {
        const result = await res.json();
        const firstOutputId = outputIds[0]!;
        const outputValue = result.outputs?.[firstOutputId];
        if (outputValue !== undefined) {
          pass(
            `Compute with { ${firstInputId}: 999 } (${firstOutputId} = ${typeof outputValue === 'number' ? outputValue.toFixed(2) : outputValue})`,
          );
        } else {
          fail('Compute with changed input', `Expected ${firstOutputId} in outputs`);
        }
      } else {
        const error = await res.json();
        fail(
          'Compute with changed input',
          `HTTP ${res.status}: ${error.error?.message || 'Unknown error'}`,
        );
      }
    } catch (err) {
      fail('Compute with changed input', err instanceof Error ? err.message : String(err));
    }
  }

  // Test 7: GET /samples/GOLD-01-pricing.xlsx
  try {
    const res = await fetch(`${baseUrl}/samples/GOLD-01-pricing.xlsx`);
    if (res.ok) {
      const bytes = await res.arrayBuffer();
      if (bytes.byteLength > 0) {
        pass(`GET /samples/GOLD-01-pricing.xlsx (${(bytes.byteLength / 1024).toFixed(1)} KB)`);
      } else {
        fail('GET /samples/GOLD-01-pricing.xlsx', 'Empty file');
      }
    } else {
      fail('GET /samples/GOLD-01-pricing.xlsx', `HTTP ${res.status}`);
    }
  } catch (err) {
    fail('GET /samples/GOLD-01-pricing.xlsx', err instanceof Error ? err.message : String(err));
  }

  // Test 8: GET / returns HTML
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
