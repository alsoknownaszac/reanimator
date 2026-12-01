/**
 * Execute security attacks against running server
 * Server must be running on http://localhost:3000
 */
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

const API_BASE = 'http://localhost:3000';
const ATTACK_DIR = 'tmp/attack-files';

interface AttackResult {
  id: string;
  file: string;
  status: number;
  error?: string;
  timeMs: number;
  rssBefore: number;
  rssAfter: number;
  health?: string;
}

const results: AttackResult[] = [];

async function checkHealth(): Promise<string> {
  try {
    const res = await fetch(`${API_BASE}/`);
    if (res.ok) return 'OK';
    return `${res.status} ${res.statusText}`;
  } catch (e: any) {
    return `FAIL: ${e.message}`;
  }
}

function getRSS(): number {
  return process.memoryUsage().rss / (1024 * 1024); // MB
}

async function uploadFile(filepath: string): Promise<{ status: number; error?: string; timeMs: number }> {
  const buffer = readFileSync(filepath);
  const filename = filepath.split('/').pop()!;
  
  const formData = new FormData();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  formData.append('file', blob, filename);
  
  const start = Date.now();
  try {
    const res = await fetch(`${API_BASE}/v1/analyses`, {
      method: 'POST',
      body: formData,
    });
    const timeMs = Date.now() - start;
    
    if (!res.ok) {
      const text = await res.text();
      let error = 'Unknown error';
      try {
        const json = JSON.parse(text);
        error = json.error?.code || json.error?.message || json.message || text;
      } catch {
        error = text.substring(0, 100);
      }
      return { status: res.status, error, timeMs };
    }
    
    return { status: res.status, timeMs };
  } catch (e: any) {
    const timeMs = Date.now() - start;
    return { status: 0, error: `CRASH: ${e.message}`, timeMs };
  }
}

async function runAttack(id: string, file: string): Promise<AttackResult> {
  console.log(`\n${id}: Testing ${file}...`);
  
  const filepath = join(ATTACK_DIR, file);
  const rssBefore = getRSS();
  const healthBefore = await checkHealth();
  
  if (healthBefore !== 'OK') {
    console.log(`  ❌ Server unhealthy before test: ${healthBefore}`);
    return {
      id,
      file,
      status: 0,
      error: `Server unhealthy: ${healthBefore}`,
      timeMs: 0,
      rssBefore,
      rssAfter: rssBefore,
      health: healthBefore,
    };
  }
  
  const result = await uploadFile(filepath);
  const rssAfter = getRSS();
  const healthAfter = await checkHealth();
  
  const rssDelta = (rssAfter - rssBefore).toFixed(1);
  
  if (result.status === 0) {
    console.log(`  ❌ CRASH: ${result.error}`);
  } else if (result.status >= 400) {
    console.log(`  ✓ REJECTED: ${result.status} ${result.error || ''} (${result.timeMs}ms, +${rssDelta} MB RSS)`);
  } else {
    console.log(`  ⚠️  ACCEPTED: ${result.status} (${result.timeMs}ms, +${rssDelta} MB RSS)`);
  }
  
  if (healthAfter !== 'OK') {
    console.log(`  ❌ Server unhealthy after test: ${healthAfter}`);
  }
  
  return {
    id,
    file,
    status: result.status,
    error: result.error,
    timeMs: result.timeMs,
    rssBefore,
    rssAfter,
    health: healthAfter !== 'OK' ? healthAfter : undefined,
  };
}

// Special test: D5 Prototype pollution with compute
async function testPrototypePollution(): Promise<AttackResult> {
  const id = 'D5';
  console.log(`\n${id}: Testing prototype pollution in compute...`);
  
  const rssBefore = getRSS();
  const healthBefore = await checkHealth();
  
  if (healthBefore !== 'OK') {
    return {
      id,
      file: 'prototype-pollution-compute',
      status: 0,
      error: `Server unhealthy: ${healthBefore}`,
      timeMs: 0,
      rssBefore,
      rssAfter: rssBefore,
      health: healthBefore,
    };
  }
  
  // First, upload a simple file to get an analysis
  const simpleFile = join(ATTACK_DIR, 'B13-empty.xlsx');
  const buffer = readFileSync(simpleFile);
  const formData = new FormData();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  formData.append('file', blob, 'simple.xlsx');
  
  try {
    const uploadRes = await fetch(`${API_BASE}/v1/analyses`, {
      method: 'POST',
      body: formData,
    });
    
    if (!uploadRes.ok) {
      return {
        id,
        file: 'prototype-pollution-compute',
        status: uploadRes.status,
        error: 'Failed to upload file for prototype test',
        timeMs: 0,
        rssBefore,
        rssAfter: getRSS(),
      };
    }
    
    const uploadData = await uploadRes.json();
    const analysisId = uploadData.id;
    
    // Now try to reanimate with prototype pollution in body
    const poisonPayload = {
      __proto__: { polluted: true },
      constructor: { prototype: { polluted: true } },
      outputs: ['Sheet1!A1'],
    };
    
    const start = Date.now();
    const reanimateRes = await fetch(`${API_BASE}/v1/analyses/${analysisId}/reanimate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(poisonPayload),
    });
    const timeMs = Date.now() - start;
    
    const rssAfter = getRSS();
    const healthAfter = await checkHealth();
    
    if (reanimateRes.status === 0 || healthAfter !== 'OK') {
      console.log(`  ❌ CRASH or server down after prototype pollution`);
      return {
        id,
        file: 'prototype-pollution-compute',
        status: 0,
        error: 'Server crashed or became unhealthy',
        timeMs,
        rssBefore,
        rssAfter,
        health: healthAfter,
      };
    }
    
    if (reanimateRes.status === 400) {
      console.log(`  ✓ REJECTED: ${reanimateRes.status} (${timeMs}ms)`);
    } else {
      console.log(`  ⚠️  ACCEPTED: ${reanimateRes.status} (${timeMs}ms) - should reject!`);
    }
    
    return {
      id,
      file: 'prototype-pollution-compute',
      status: reanimateRes.status,
      timeMs,
      rssBefore,
      rssAfter,
      health: healthAfter !== 'OK' ? healthAfter : undefined,
    };
  } catch (e: any) {
    return {
      id,
      file: 'prototype-pollution-compute',
      status: 0,
      error: `CRASH: ${e.message}`,
      timeMs: 0,
      rssBefore,
      rssAfter: getRSS(),
    };
  }
}

// Main execution
async function main() {
  console.log('='.repeat(60));
  console.log('SECURITY AUDIT: Attack Execution');
  console.log('='.repeat(60));
  
  // Check server is running
  const health = await checkHealth();
  if (health !== 'OK') {
    console.error(`\n❌ Server is not running or unhealthy: ${health}`);
    console.error('Start server with: npm run dev');
    process.exit(1);
  }
  
  console.log(`✓ Server is healthy at ${API_BASE}\n`);
  
  // Run file-based attacks
  const attacks = [
    { id: 'B3', file: 'B3-zip-bomb.xlsx', desc: 'Zip bomb (>100MB uncompressed)' },
    { id: 'B4', file: 'B4-50k-formulas.xlsx', desc: '50,000 formulas' },
    { id: 'B5', file: 'B5-nested-500.xlsx', desc: '500-level nested formula' },
    { id: 'B6', file: 'B6-long-formula.xlsx', desc: '5,000-char formula' },
    { id: 'B9', file: 'B9-200-sheets.xlsx', desc: '200 sheets' },
    { id: 'B10', file: 'B10-external-link.xlsx', desc: 'External link [Book2.xlsx]' },
    { id: 'B11', file: 'B11-vba.xlsx', desc: '.xlsm with VBA renamed .xlsx' },
    { id: 'B12-CSV', file: 'B12-csv.xls', desc: 'CSV renamed .xls' },
    { id: 'B12-HTML', file: 'B12-html.xls', desc: 'HTML renamed .xls' },
    { id: 'B13', file: 'B13-empty.xlsx', desc: 'No formulas (should accept)' },
    { id: 'D6', file: 'D6-extreme-numbers.xlsx', desc: 'Extreme numbers (1e308, NaN)' },
    { id: 'A1', file: 'A1-xss.xlsx', desc: 'XSS payloads in labels' },
  ];
  
  for (const attack of attacks) {
    const result = await runAttack(attack.id, attack.file);
    results.push(result);
    await new Promise(resolve => setTimeout(resolve, 100)); // Brief pause between attacks
  }
  
  // Run prototype pollution test
  const protoResult = await testPrototypePollution();
  results.push(protoResult);
  
  // Print summary table
  console.log('\n' + '='.repeat(60));
  console.log('RESULTS SUMMARY');
  console.log('='.repeat(60));
  console.log('ID     | File                      | Status | Time(ms) | RSS(MB) | Health');
  console.log('-'.repeat(90));
  
  for (const r of results) {
    const statusStr = r.status === 0 ? 'CRASH' : r.status.toString().padEnd(6);
    const fileStr = r.file.substring(0, 25).padEnd(25);
    const timeStr = r.timeMs.toString().padStart(8);
    const rssStr = `+${(r.rssAfter - r.rssBefore).toFixed(1)}`.padStart(7);
    const healthStr = r.health || 'OK';
    
    console.log(`${r.id.padEnd(6)} | ${fileStr} | ${statusStr} | ${timeStr} | ${rssStr} | ${healthStr}`);
  }
  
  console.log('\n' + '='.repeat(60));
  
  // Count failures
  const crashes = results.filter(r => r.status === 0 || r.health).length;
  const accepted = results.filter(r => r.status > 0 && r.status < 400).length;
  const rejected = results.filter(r => r.status >= 400).length;
  
  console.log(`\nCRASHES: ${crashes}`);
  console.log(`ACCEPTED: ${accepted}`);
  console.log(`REJECTED: ${rejected}`);
  console.log(`TOTAL: ${results.length}`);
  
  if (crashes > 0) {
    console.log('\n❌ CRITICAL: Server crashed or became unhealthy during tests');
  }
  
  // Write results to file
  const output = JSON.stringify(results, null, 2);
  const { writeFileSync } = await import('fs');
  writeFileSync('tmp/attack-results.json', output);
  console.log('\nResults written to tmp/attack-results.json');
}

main().catch(console.error);
