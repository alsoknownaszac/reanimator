/**
 * TC-ZIP-01: Byte-identical ZIP for same input
 * TC-PKG-01: buildPackage on GOLD-01 and GOLD-05
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { createHash } from 'crypto';
import { buildPackage } from '../../../src/domain/report/package.js';

describe('TC-ZIP-01: Deterministic ZIP', () => {
  it('same input produces byte-identical ZIP', async () => {
    const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');

    const result1 = await buildPackage(bytes, 'GOLD-01-pricing.xlsx', { seed: 42, scenarios: 100 });
    const result2 = await buildPackage(bytes, 'GOLD-01-pricing.xlsx', { seed: 42, scenarios: 100 });

    const hash1 = createHash('sha256').update(result1.zip).digest('hex');
    const hash2 = createHash('sha256').update(result2.zip).digest('hex');

    expect(hash1).toBe(hash2);
  }, 30000);
});

describe('TC-PKG-01: buildPackage on GOLD fixtures', () => {
  it('buildPackage on GOLD-01', async () => {
    const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const result = await buildPackage(bytes, 'GOLD-01-pricing.xlsx', { seed: 42, scenarios: 100 });

    expect(result.zip).toBeInstanceOf(Uint8Array);
    expect(result.zip.length).toBeGreaterThan(0);
    expect(result.proof).toBeDefined();
    expect(result.health).toBeDefined();
    expect(result.analysis).toBeDefined();
  }, 30000);

  it('buildPackage on GOLD-05 (unsupported functions)', async () => {
    const bytes = readFileSync('demo/GOLD-05-unsupported.xlsx');
    const result = await buildPackage(bytes, 'GOLD-05-unsupported.xlsx', {
      seed: 42,
      scenarios: 100,
    });

    expect(result.zip).toBeInstanceOf(Uint8Array);
    expect(result.zip.length).toBeGreaterThan(0);

    // Should have unsupported cells
    expect(result.analysis.unsupportedFormulas.length).toBeGreaterThan(0);
  }, 30000);
});
