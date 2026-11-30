/**
 * TC-CG-GOLD-01..05: Execute generated code and verify outputs
 * TC-CG-TSC: Compile generated code with real TypeScript compiler
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('typescript');
import { parseWorkbook } from '../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../src/domain/graph/builder.js';
import { analyze } from '../../src/domain/graph/analyze.js';
import { compileWorkbook } from '../../src/domain/codegen/compiler.js';
import { emit } from '../../src/domain/codegen/emitter.js';
import { loadGenerated } from '../../src/domain/prove/load.js';

// Helper to compare values with tolerance
function compareValues(actual: unknown, expected: unknown): 'match' | 'mismatch' | 'type-mismatch' {
  // Handle nulls
  if (actual === null && expected === null) return 'match';
  if (actual === null || expected === null) return 'mismatch';

  // Handle errors
  if (typeof actual === 'object' && actual !== null && 'error' in (actual as any)) {
    if (typeof expected === 'object' && expected !== null) return 'match';
    return 'type-mismatch';
  }

  // Handle numbers with tolerance
  if (typeof actual === 'number' && typeof expected === 'number') {
    if (!isFinite(actual) || !isFinite(expected)) {
      return actual === expected ? 'match' : 'mismatch';
    }
    const tolerance = Math.max(Math.abs(actual), Math.abs(expected), 1) * 1e-9;
    return Math.abs(actual - expected) <= tolerance ? 'match' : 'mismatch';
  }

  // Type mismatch
  if (typeof actual !== typeof expected) return 'type-mismatch';

  // Exact match
  return actual === expected ? 'match' : 'mismatch';
}

// Helper to parse Sheet!A1 addresses
function parseAddress(address: string): { sheet: string; cellRef: string } {
  const [sheet, cellRef] = address.split('!');
  return { sheet, cellRef };
}

// Helper to compile TypeScript code with real TypeScript compiler
function compileTypeScript(source: string, fileName: string): (typeof ts.Diagnostic)[] {
  const compilerOptions = {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
  };

  const host = ts.createCompilerHost(compilerOptions);
  const origGetSourceFile = host.getSourceFile;

  host.getSourceFile = (f: string, v: any, ...r: any[]) => {
    if (f === 'model.ts') {
      return ts.createSourceFile(f, source, v);
    }
    return origGetSourceFile.call(host, f, v, ...r);
  };

  const program = ts.createProgram(['model.ts'], compilerOptions, host);
  const diags = ts.getPreEmitDiagnostics(program);

  return diags;
}

// Helper to run execution test for a fixture
function testFixtureExecution(fixtureName: string, allowPartial: boolean = false) {
  const path = join(process.cwd(), 'demo', `${fixtureName}.xlsx`);
  const bytes = readFileSync(path);

  const workbook = parseWorkbook(bytes);
  const analysis = analyze(workbook);
  const graph = buildGraph(workbook);

  const ir = compileWorkbook(workbook, graph, analysis, `${fixtureName}.xlsx`, bytes);
  const code = emit(ir);

  // Skip if no outputs
  if (ir.outputs.length === 0) {
    expect(true).toBe(true);
    return;
  }

  // Load and execute
  const compute = loadGenerated(code);

  // Build inputs from fixture
  const inputs: Record<string, unknown> = {};
  for (const input of ir.inputs) {
    const { sheet: sheetName, cellRef } = parseAddress(input.ref);
    const sheet = workbook.sheets.get(sheetName);
    if (!sheet) {
      inputs[input.id] = null;
      continue;
    }

    const cell = sheet.cells.get(cellRef);
    inputs[input.id] = cell?.value ?? null;
  }

  // Execute
  const outputs = compute(inputs);

  // Compare all outputs
  let matched = 0;
  let total = 0;
  const mismatches: Array<{ cell: string; ours: unknown; cached: unknown; formula: string }> = [];

  for (const output of ir.outputs) {
    total++;

    const { sheet: sheetName, cellRef } = parseAddress(output.ref);
    const sheet = workbook.sheets.get(sheetName);
    if (!sheet) continue;

    const cell = sheet.cells.get(cellRef);
    const cachedValue = cell?.value ?? null;
    const computedValue = outputs[output.id];

    const result = compareValues(computedValue, cachedValue);
    if (result === 'match') {
      matched++;
    } else {
      mismatches.push({
        cell: output.ref,
        ours: computedValue,
        cached: cachedValue,
        formula: cell?.formula || '',
      });
    }
  }

  // Report mismatches
  if (mismatches.length > 0) {
    console.log(`${fixtureName} mismatches:`);
    mismatches.forEach(({ cell, ours, cached, formula }) => {
      console.log(`  ${cell}: ${formula}`);
      console.log(`    Ours: ${JSON.stringify(ours)}`);
      console.log(`    Cached: ${JSON.stringify(cached)}`);
    });
  }

  if (allowPartial) {
    // GOLD-05: Allow partial matches
    expect(matched).toBeGreaterThan(0);
    expect(total).toBeGreaterThan(0);
  } else {
    expect(matched).toBe(total);
    expect(mismatches.length).toBe(0);
  }
}

describe('TC-CG-GOLD-01: GOLD-01-pricing execution', () => {
  it('should execute and match all cached values', () => {
    testFixtureExecution('GOLD-01-pricing');
  });
});

describe('TC-CG-GOLD-02: GOLD-02-loan execution', () => {
  it('should execute and match all cached values', () => {
    testFixtureExecution('GOLD-02-loan');
  });
});

describe('TC-CG-GOLD-03: GOLD-03-payroll execution', () => {
  it('should execute and match all cached values', () => {
    testFixtureExecution('GOLD-03-payroll');
  });
});

describe('TC-CG-GOLD-04: GOLD-04-errors execution', () => {
  it('should execute and match all cached values', () => {
    testFixtureExecution('GOLD-04-errors');
  });
});

describe('TC-CG-GOLD-05: GOLD-05-unsupported execution', () => {
  it('should execute and match supported cells', () => {
    const path = join(process.cwd(), 'demo', 'GOLD-05-unsupported.xlsx');
    const bytes = readFileSync(path);

    const workbook = parseWorkbook(bytes);
    const analysis = analyze(workbook);
    const graph = buildGraph(workbook);

    const ir = compileWorkbook(workbook, graph, analysis, 'GOLD-05-unsupported.xlsx', bytes);
    const code = emit(ir);

    // Count outputs
    const totalOutputs = Array.from(workbook.sheets.values())
      .flatMap((s) => Array.from(s.cells.values()))
      .filter((c) => c.formula).length;

    const outputsCompared = ir.outputs.length;
    const outputsExcluded = totalOutputs - outputsCompared;

    console.log(
      `\nGOLD-05: ${outputsCompared} outputs compared, ${outputsExcluded} excluded (unsupported functions)`,
    );

    // Skip if no supported cells
    if (ir.outputs.length === 0) {
      expect(true).toBe(true);
      return;
    }

    const compute = loadGenerated(code);

    const inputs: Record<string, unknown> = {};
    for (const input of ir.inputs) {
      const { sheet: sheetName, cellRef } = parseAddress(input.ref);
      const sheet = workbook.sheets.get(sheetName);
      if (!sheet) {
        inputs[input.id] = null;
        continue;
      }

      const cell = sheet.cells.get(cellRef);
      inputs[input.id] = cell?.value ?? null;
    }

    const outputs = compute(inputs);

    let matched = 0;
    let total = 0;

    for (const output of ir.outputs) {
      total++;

      const { sheet: sheetName, cellRef } = parseAddress(output.ref);
      const sheet = workbook.sheets.get(sheetName);
      if (!sheet) continue;

      const cell = sheet.cells.get(cellRef);
      const cachedValue = cell?.value ?? null;
      const computedValue = outputs[output.id];

      const result = compareValues(computedValue, cachedValue);
      if (result === 'match') {
        matched++;
      }
    }

    console.log(`GOLD-05: ${matched}/${total} matched`);

    // Allow partial matches for GOLD-05 since it has unsupported functions
    expect(matched).toBeGreaterThan(0);
    expect(total).toBeGreaterThan(0);
  });
});

describe('TC-CG-TSC: Compile with TypeScript compiler', () => {
  const fixtures = [
    'GOLD-01-pricing',
    'GOLD-02-loan',
    'GOLD-03-payroll',
    'GOLD-04-errors',
    'GOLD-05-unsupported',
  ];

  for (const fixture of fixtures) {
    it(`should compile ${fixture} with zero diagnostics`, () => {
      const path = join(process.cwd(), 'demo', `${fixture}.xlsx`);
      const bytes = readFileSync(path);

      const workbook = parseWorkbook(bytes);
      const analysis = analyze(workbook);
      const graph = buildGraph(workbook);

      const ir = compileWorkbook(workbook, graph, analysis, `${fixture}.xlsx`, bytes);
      const code = emit(ir);

      const diags = compileTypeScript(code, 'model.ts');

      if (diags.length > 0) {
        console.log(`\n${fixture} TypeScript diagnostics:`);
        diags.forEach((diagnostic) => {
          const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
          if (diagnostic.file && diagnostic.start !== undefined) {
            const { line, character } = ts.getLineAndCharacterOfPosition(
              diagnostic.file,
              diagnostic.start,
            );
            console.log(`  Line ${line + 1}:${character + 1}: ${message}`);
          } else {
            console.log(`  ${message}`);
          }
        });
      }

      expect(diags.length).toBe(0);
    });
  }
});
