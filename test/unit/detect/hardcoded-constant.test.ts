/**
 * TC-DET-01: HARDCODED_CONSTANT fires on GOLD-04's planted cell
 * TC-DET-02: No findings on GOLD-01..03
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { detectHardcodedConstants } from '../../../src/domain/detect/hardcoded-constant.js';

describe('TC-DET-01: HARDCODED_CONSTANT on GOLD-04', () => {
  it('flags exactly one cell in GOLD-04', () => {
    const bytes = readFileSync('demo/GOLD-04-errors.xlsx');
    const workbook = parseWorkbook(bytes);

    const findings = detectHardcodedConstants(workbook);

    // Should find exactly 1 finding
    expect(findings.length).toBe(1);

    // Should be EdgeCases!C3 (the planted hardcoded constant)
    const finding = findings[0]!;
    expect(finding.rule).toBe('HARDCODED_CONSTANT');
    expect(finding.cell).toBe('EdgeCases!C3');
    expect(finding.message).toContain('flagged a likely error');
    expect(finding.message).toContain('10'); // The literal
    expect(finding.message).toContain('B1'); // The cell neighbors reference
  });
});

describe('TC-DET-02: No false positives on GOLD-01..03', () => {
  it('no findings on GOLD-01', () => {
    const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const workbook = parseWorkbook(bytes);

    const findings = detectHardcodedConstants(workbook);

    expect(findings.length).toBe(0);
  });

  it('no findings on GOLD-02', () => {
    const bytes = readFileSync('demo/GOLD-02-loan.xlsx');
    const workbook = parseWorkbook(bytes);

    const findings = detectHardcodedConstants(workbook);

    expect(findings.length).toBe(0);
  });

  it('no findings on GOLD-03', () => {
    const bytes = readFileSync('demo/GOLD-03-payroll.xlsx');
    const workbook = parseWorkbook(bytes);

    const findings = detectHardcodedConstants(workbook);

    expect(findings.length).toBe(0);
  });
});
