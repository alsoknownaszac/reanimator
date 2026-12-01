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
  workbook: Workbook;
  analysis: Analysis;
}

export default async function analyzeWorker(
  input: AnalyzeWorkerInput,
): Promise<AnalyzeWorkerOutput> {
  const { fileBytes, limits } = input;

  // Parse
  const workbook = parseWorkbook(Buffer.from(fileBytes));

  // Check limits
  const violation = checkWorkbookLimits(workbook, limits);
  if (violation) {
    const error = new Error(violation.message) as Error & { code: string; details: unknown };
    error.code = 'WORKBOOK_TOO_COMPLEX';
    error.details = { limit: violation.limit, value: violation.value, max: violation.max };
    throw error;
  }

  // Analyze
  const graph = buildGraph(workbook);
  const analysis = analyze(workbook);

  return { workbook, analysis };
}
