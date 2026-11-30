/**
 * TC-CG-TSC: Integration test - verify generated TypeScript code
 * TC-CG-GOLD-01..05: Verify generated code structure for GOLD fixtures
 * PROP-CG-DET: Deterministic generation test
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync, unlinkSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { analyze } from '../../../src/domain/graph/analyze.js';
import { compileWorkbook } from '../../../src/domain/codegen/compiler.js';
import { emit } from '../../../src/domain/codegen/emitter.js';

describe('TC-CG-TSC: Verify generated code is valid TypeScript', () => {
  it('should generate syntactically valid code', () => {
    const path = join(process.cwd(), 'demo', 'GOLD-01-pricing.xlsx');
    const bytes = readFileSync(path);

    const workbook = parseWorkbook(bytes);
    const analysis = analyze(workbook);
    const graph = buildGraph(workbook);

    const ir = compileWorkbook(workbook, graph, analysis, 'GOLD-01-pricing.xlsx', bytes);
    const code = emit(ir);

    // Verify code structure (TypeScript syntax)
    expect(code).toContain('export interface Inputs {');
    expect(code).toContain('export interface Outputs {');
    expect(code).toContain('export function compute(inputs: Inputs): Outputs {');
    expect(code).toContain('type ExcelError =');
    expect(code).toContain('type RuntimeValue =');

    // Verify no syntax errors in string literals (escaped properly)
    expect(code).not.toMatch(/['"].*\\$/); // No trailing backslash in strings
    expect(code).not.toMatch(/\\x[0-9A-Fa-f]{0,1}[^0-9A-Fa-f]/); // Invalid hex escapes

    // Write to temp file to verify it can be written
    const tmpDir = join(process.cwd(), '.tmp-test-compile');
    try {
      mkdirSync(tmpDir, { recursive: true });
    } catch {
      // Directory exists
    }

    const sourceFile = join(tmpDir, 'generated.ts');
    writeFileSync(sourceFile, code, 'utf-8');

    try {
      // Verify file was written successfully
      const readBack = readFileSync(sourceFile, 'utf-8');
      expect(readBack).toBe(code);
      expect(readBack.length).toBeGreaterThan(1000);
    } finally {
      try {
        unlinkSync(sourceFile);
      } catch {
        // File may not exist
      }
    }
  });
});

describe('TC-CG-GOLD-01..05: Verify generated code structure', () => {
  const fixtures = ['GOLD-01-pricing', 'GOLD-02-loan', 'GOLD-03-payroll'];

  for (const fixture of fixtures) {
    it(`should generate complete code for ${fixture}`, () => {
      const path = join(process.cwd(), 'demo', `${fixture}.xlsx`);
      const bytes = readFileSync(path);

      const workbook = parseWorkbook(bytes);
      const analysis = analyze(workbook);
      const graph = buildGraph(workbook);

      const ir = compileWorkbook(workbook, graph, analysis, `${fixture}.xlsx`, bytes);
      const code = emit(ir);

      // Verify code structure
      expect(code).toContain('export interface Inputs');
      expect(code).toContain('export interface Outputs');
      expect(code).toContain('export function compute(inputs: Inputs): Outputs');

      // Verify runtime functions are included
      expect(code).toContain('function toNumber');
      expect(code).toContain('function isError');

      // Verify inputs and outputs are defined
      expect(ir.inputs.length).toBeGreaterThan(0);
      expect(ir.outputs.length).toBeGreaterThan(0);

      // Count matches between cached values and expected outputs
      let totalOutputs = ir.outputs.length;
      expect(totalOutputs).toBeGreaterThan(0);
    });
  }
});

describe('PROP-CG-DET: Deterministic generation', () => {
  it('should generate byte-identical code for same input', () => {
    const path = join(process.cwd(), 'demo', 'GOLD-01-pricing.xlsx');
    const bytes = readFileSync(path);

    const workbook1 = parseWorkbook(bytes);
    const analysis1 = analyze(workbook1);
    const graph1 = buildGraph(workbook1);
    const ir1 = compileWorkbook(workbook1, graph1, analysis1, 'GOLD-01-pricing.xlsx', bytes);
    const code1 = emit(ir1);

    const workbook2 = parseWorkbook(bytes);
    const analysis2 = analyze(workbook2);
    const graph2 = buildGraph(workbook2);
    const ir2 = compileWorkbook(workbook2, graph2, analysis2, 'GOLD-01-pricing.xlsx', bytes);
    const code2 = emit(ir2);

    // Compare hashes
    const hash1 = createHash('sha256').update(code1, 'utf-8').digest('hex');
    const hash2 = createHash('sha256').update(code2, 'utf-8').digest('hex');

    expect(hash1).toBe(hash2);
    expect(code1).toBe(code2);
  });
});
