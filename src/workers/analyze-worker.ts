/**
 * Worker for parse + analyze (runs off the request thread)
 */
import { parseWorkbook } from '../adapters/sheetjs/parser.js';
import { buildGraph } from '../domain/graph/builder.js';
import { analyze } from '../domain/graph/analyze.js';
import { checkWorkbookLimits } from '../domain/workbook/limits.js';
import type { Analysis } from '../domain/graph/types.js';
import type { Workbook } from '../domain/workbook/types.js';

export interface AnalyzeWorkerInput {
  fileBytes: Uint8Array;
  limits: {
    maxFormulaLength: number;
    maxNestingDepth: number;
    maxFormulaCells: number;
    maxSheets: number;
  };
}

export interface AnalyzeWorkerOutput {
  ok: true;
  result: {
    workbook: Workbook;
    analysis: Analysis;
  };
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
  const { fileBytes, limits } = input;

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

    // Analyze
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);

    return { ok: true, result: { workbook, analysis } };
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
