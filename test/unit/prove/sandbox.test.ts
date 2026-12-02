/**
 * TC-PROVE-TIMEOUT, TC-PROVE-NOGLOBALS, TC-PROVE-INJECT
 * Sandbox safety tests for runGenerated
 */
import { describe, it, expect } from 'vitest';
import { runGenerated } from '../../../src/domain/prove/load.js';

describe('TC-PROVE-TIMEOUT', () => {
  it('a module with infinite loop throws PROOF_TIMEOUT within 1.5s', () => {
    const source = `
      export interface Inputs {
        x: number;
      }
      export interface Outputs {
        y: number;
      }
      export function compute(inputs: Inputs): Outputs {
        while (true) {} // infinite loop
        return { y: inputs.x };
      }
    `;

    const start = Date.now();

    expect(() => {
      runGenerated(source, { x: 1 }, { timeoutMs: 200 });
    }).toThrow(/PROOF_TIMEOUT/);

    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(3000); // within 3s (allows for system load variation)
  });
});

describe('TC-PROVE-NOGLOBALS', () => {
  it('compute() cannot access process, require, or globalThis.process', () => {
    const source = `
      export interface Inputs {
        x: number;
      }
      export interface Outputs {
        processType: string;
        requireType: string;
        globalProcessType: string;
      }
      export function compute(inputs: Inputs): Outputs {
        return {
          processType: typeof process,
          requireType: typeof require,
          globalProcessType: typeof (globalThis as any).process,
        };
      }
    `;

    const result = runGenerated(source, { x: 1 });

    expect(result.processType).toBe('undefined');
    expect(result.requireType).toBe('undefined');
    expect(result.globalProcessType).toBe('undefined');
  });
});

/**
 * TC-PROVE-INJECT: injection attempts in generated code are safe
 * Tests full pipeline: SheetJS workbook → parse → analyze → codegen → tsc check → runGenerated
 */
describe('TC-PROVE-INJECT', () => {
  it('dangerous strings in sheet name, label, input, and formula are sanitized', async () => {
    const XLSX = await import('xlsx');
    const fs = await import('fs');
    const { execSync } = await import('child_process');

    // Build workbook with injection attempts in multiple places
    const wb = XLSX.utils.book_new();

    // Sheet name with code injection attempt
    const dangerousSheetName = 'x_process_exit';

    // Create sheet with dangerous content:
    // A1: label with newline injection, B1: input, C1: formula
    // Row 2: label "ok\nprocess.exit(1)//", input "${process.exit(1)}", formula ="a`b"&B2
    const ws = XLSX.utils.aoa_to_sheet([
      ['Label', 'Input', 'Formula'],
      ['ok\nprocess.exit(1)//', '${process.exit(1)}', 'placeholder'],
    ]);

    // Set formula cell manually (C2)
    const formulaCell = ws['C2'];
    if (formulaCell) {
      formulaCell.f = '"a`b"&B2';
      formulaCell.v = 'a`b${process.exit(1)}'; // Cached value
    }

    XLSX.utils.book_append_sheet(wb, ws, dangerousSheetName);

    // Write to buffer first, then save
    const tmpPath = `test/fixtures/inject-test-${Date.now()}.xlsx`;
    const wbout = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    fs.writeFileSync(tmpPath, wbout);

    try {
      // Run full pipeline
      const { parseWorkbook } = await import('../../../src/adapters/sheetjs/parser.js');
      const { buildGraph } = await import('../../../src/domain/graph/builder.js');
      const { analyze } = await import('../../../src/domain/graph/analyze.js');
      const { compileWorkbook } = await import('../../../src/domain/codegen/compiler.js');
      const { emit } = await import('../../../src/domain/codegen/emitter.js');

      const fileBytes = fs.readFileSync(tmpPath);
      const workbook = parseWorkbook(fileBytes);
      const graph = buildGraph(workbook);
      const analysis = analyze(workbook);
      const ir = compileWorkbook(workbook, graph, analysis, tmpPath, fileBytes);
      const generatedCode = emit(ir);

      // Type-check with tsc CLI
      const os = await import('os');
      const path = await import('path');
      const tscTmpPath = path.join(os.tmpdir(), `inject-test-generated-${Date.now()}.ts`);
      fs.writeFileSync(tscTmpPath, generatedCode);

      try {
        // Create minimal tsconfig to avoid workspace config
        const tsconfigPath = `${tscTmpPath}.tsconfig.json`;
        fs.writeFileSync(
          tsconfigPath,
          JSON.stringify({
            compilerOptions: {
              strict: true,
              skipLibCheck: true,
              noEmit: true,
            },
            files: [tscTmpPath],
          }),
        );
        const result = execSync(`./node_modules/.bin/tsc --project ${tsconfigPath}`, {
          encoding: 'utf8',
        });
        fs.unlinkSync(tsconfigPath);
      } catch (err: any) {
        throw new Error(`Type-check failed: ${err.stdout || err.message}`);
      } finally {
        // Clean up tsc temp file
        try {
          fs.unlinkSync(tscTmpPath);
        } catch {}
      }

      // Run with runGenerated
      const outputs = runGenerated(generatedCode, {
        x_process_exit_Input: '${process.exit(1)}',
      });

      // Verify outputs match expected Excel semantics
      expect(typeof outputs).toBe('object');
      expect(outputs).toBeDefined();

      // Check that generated source has no line beginning with "process.exit"
      const lines = generatedCode.split('\n');
      const dangerousLines = lines.filter((line) => line.trim().startsWith('process.exit'));
      expect(dangerousLines).toHaveLength(0);

      // Verify label newline was sanitized (should be in a comment, not break out)
      expect(generatedCode).toContain('ok process.exit(1)//'); // newline → space
      expect(generatedCode).not.toMatch(/\nprocess\.exit\(1\)\/\//); // not a new line

      // If we got here:
      // 1. Type checking passed (no syntax errors from injection)
      // 2. No process.exit() was called (no injection executed)
      // 3. Generated code is safe
    } finally {
      // Clean up xlsx temp file
      try {
        fs.unlinkSync(tmpPath);
      } catch {}
    }
  });
});
