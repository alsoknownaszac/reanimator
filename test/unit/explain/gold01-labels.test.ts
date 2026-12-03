/**
 * TC-EXPLAIN-GOLD01: Tests GOLD-01 explanation labels are correct
 *
 * Expected output format:
 * - Results use combined row label + column header (deduplicated)
 * - Grouped steps use "For each X: ..." without listing all IDs (non-technical friendly)
 * - Cross-sheet references use that cell's column header
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Set test environment
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.LOG_LEVEL = 'error';

import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { analyze } from '../../../src/domain/graph/analyze.js';
import { generateExplanationReport } from '../../../src/domain/explain/index.js';

describe('TC-EXPLAIN-GOLD01: GOLD-01 explanation labels', () => {
  let report: ReturnType<typeof generateExplanationReport>;

  beforeAll(async () => {
    const filePath = join(process.cwd(), 'demo', 'GOLD-01-pricing.xlsx');
    const buffer = readFileSync(filePath);
    const workbook = parseWorkbook(buffer);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const outputAddresses = analysis.outputs.map((o) => o.address);
    report = generateExplanationReport(workbook, graph, analysis, outputAddresses);
  });

  it('should have correct overview', () => {
    // Overview should be user-friendly, not list all inputs
    expect(report.overview).toMatch(/settings/i);
    expect(report.overview).toMatch(/results/i);
  });

  it('should have 3 results with correct labels', () => {
    expect(report.results).toHaveLength(3);

    // Invoice!C6 = "Grand Total" row + "Subtotal" column → "Grand total subtotal"
    const c6 = report.results.find((r) => r.cell === 'Invoice!C6');
    expect(c6).toBeDefined();
    expect(c6!.explanation).toBe('Grand total subtotal = add up the Subtotal column');

    // Invoice!D6 = "Grand Total" row + "Tax" column → "Grand total tax"
    const d6 = report.results.find((r) => r.cell === 'Invoice!D6');
    expect(d6).toBeDefined();
    expect(d6!.explanation).toBe('Grand total tax = add up the Tax column');

    // Invoice!E6 = "Grand Total" row + "Total" column → "Grand total" (dedupe "Total")
    const e6 = report.results.find((r) => r.cell === 'Invoice!E6');
    expect(e6).toBeDefined();
    expect(e6!.explanation).toBe('Grand total = add up the Total column');
  });

  it('should have grouped steps with column headers (no long ID lists)', () => {
    // Steps should be grouped with "For each product: ..." - no long list of IDs
    expect(report.steps.length).toBeGreaterThan(0);

    // Find the Subtotal step
    const subtotalStep = report.steps.find((s) => s.explanation.includes('Subtotal ='));
    expect(subtotalStep).toBeDefined();
    // Should say "For each product:" not list all products
    // The row kind comes from the data: Invoice!A1 is "Item" (was a hard-coded "product" rule)
    expect(subtotalStep!.explanation).toMatch(/For each item:/);
    // Should NOT contain a long list in parentheses
    expect(subtotalStep!.explanation).not.toMatch(/\([^)]{30,}\)/);
    // Should reference column headers
    expect(subtotalStep!.explanation).toContain('Quantity');
    expect(subtotalStep!.explanation).toContain('Unit Price');

    // Find the Tax step
    const taxStep = report.steps.find((s) => s.explanation.includes('Tax ='));
    expect(taxStep).toBeDefined();
    // Tax = ROUND(C2*PriceList!C2,2) = Subtotal × Tax Rate, rounded to 2 decimal places
    expect(taxStep!.explanation).toContain('Subtotal');
    expect(taxStep!.explanation).toContain('Tax Rate');
    expect(taxStep!.explanation).toMatch(/rounded to 2 decimal/);

    // Find the Total step
    const totalStep = report.steps.find((s) => s.explanation.includes('Total = Subtotal + Tax'));
    expect(totalStep).toBeDefined();
  });
});
