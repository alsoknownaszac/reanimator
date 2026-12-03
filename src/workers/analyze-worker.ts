/**
 * Worker for parse + analyze (runs off the request thread)
 */
import { parseWorkbook } from '../adapters/sheetjs/parser.js';
import { buildGraph } from '../domain/graph/builder.js';
import { analyze } from '../domain/graph/analyze.js';
import { checkWorkbookLimits } from '../domain/workbook/limits.js';
import { compileWorkbook } from '../domain/codegen/compiler.js';
import { buildAnalysis } from '../domain/analysis/builder.js';
import { summarizeWorkbook } from '../domain/explain/summary.js';
import type { Analysis } from '../adapters/store/types.js';

export interface AnalyzeWorkerInput {
  fileBytes: Uint8Array;
  id: string;
  fileName: string;
  limits: {
    maxFormulaLength: number;
    maxNestingDepth: number;
    maxFormulaCells: number;
    maxSheets: number;
    maxFilledCells?: number;
  };
}

export interface AnalyzeWorkerOutput {
  ok: true;
  // Only the finished summary crosses back to the main thread (not the whole workbook)
  result: { analysis: Analysis };
}

export interface AnalyzeWorkerError {
  ok: false;
  code: string;
  message: string;
  details?: unknown;
}

export default async function analyzeWorker(
  input: AnalyzeWorkerInput,
): Promise<AnalyzeWorkerOutput | AnalyzeWorkerError> {
  const { fileBytes, limits, id, fileName } = input;

  try {
    // Parse
    const workbook = parseWorkbook(Buffer.from(fileBytes));

    // Check limits
    const violation = checkWorkbookLimits(workbook, limits);
    if (violation) {
      return {
        ok: false,
        code: 'WORKBOOK_TOO_COMPLEX',
        message: violation.message,
        details: { limit: violation.limit, value: violation.value, max: violation.max },
      };
    }

    // Analyze: the dependency graph is built once and reused
    const bytes = Buffer.from(fileBytes);
    const graph = buildGraph(workbook);
    const graphAnalysis = analyze(workbook, graph);
    const ir = compileWorkbook(workbook, graph, graphAnalysis, fileName, bytes);
    const analysis = buildAnalysis(id, fileName, workbook, graph, graphAnalysis, ir);
    analysis.summary = summarizeWorkbook(workbook, graph, graphAnalysis, ir.inputs);

    return { ok: true, result: { analysis } };
  } catch (err) {
    if (err instanceof Error) {
      // Domain errors carry their code; use it rather than guessing from the message
      const code = (err as Error & { code?: unknown }).code;
      if (
        code === 'NO_FORMULAS' ||
        code === 'UNSUPPORTED_FILE_TYPE' ||
        code === 'WORKBOOK_UNREADABLE' ||
        code === 'WORKBOOK_TOO_COMPLEX'
      ) {
        return { ok: false, code, message: err.message };
      }
      // Map known domain errors
      if (err.message.includes('no formula cells')) {
        return { ok: false, code: 'NO_FORMULAS', message: err.message };
      }
      if (err.message.includes('UNSUPPORTED_FILE_TYPE')) {
        return { ok: false, code: 'UNSUPPORTED_FILE_TYPE', message: err.message };
      }
      // Generic parse error
      return { ok: false, code: 'WORKBOOK_UNREADABLE', message: 'Failed to parse workbook' };
    }
    return { ok: false, code: 'INTERNAL', message: 'An internal error occurred' };
  }
}
