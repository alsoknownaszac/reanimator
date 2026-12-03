import type { WorkbookSummary } from '../../domain/explain/summary.js';
/**
 * Store types
 */
import type { Finding } from '../../domain/detect/types.js';
import type { ExplanationReport } from '../../domain/explain/index.js';

export interface CellRef {
  id?: string; // IR input/output identifier
  cell: string;
  label?: string;
  type?: 'number' | 'string' | 'boolean' | 'date' | 'text';
  value?: unknown; // For inputs only
}

export interface SheetInfo {
  name: string;
  cells: number;
  formulaCells: number;
}

export interface FunctionUsage {
  name: string;
  cells: number;
  supported: boolean;
}

export interface UnsupportedCell {
  cell: string;
  reason: string;
}

export interface Analysis {
  id: string;
  fileName: string;
  sheets: SheetInfo[];
  formulaCells: number;
  functions: FunctionUsage[];
  inputs: CellRef[];
  outputs: CellRef[];
  unsupported: UnsupportedCell[];
  expiresAt: string; // ISO timestamp
  summary?: WorkbookSummary; // Plain-English summary for the Review screen and Calculator
}

export interface GeneratedInfo {
  files: string[];
  linesOfCode: number;
}

export interface ProofSummary {
  reproduced: {
    cells: number;
    of: number;
  };
  breakdown: {
    formulaCells: number;
    supported: number;
    unsupported: number;
    dependentOnUnsupported: number;
    matched: number;
    mismatched: number;
  };
  scenario?: {
    scenarios: number;
    seed: number;
    cellsChecked: number;
    cellsAgreed: number;
    oracleUnavailable: number;
    counterexamplesCount: number;
  };
}

export interface ReanimationResult {
  id: string;
  summary: string; // Plain-English summary of the proof result
  generated: GeneratedInfo;
  proof: ProofSummary;
  health: {
    findings: Finding[];
  };
  notReproduced: UnsupportedCell[];
  zipBytes: Uint8Array;
  // For compute endpoint
  generatedSource: string;
  inputsWithValues: Array<{ id: string; value: unknown }>;
  outputIds: string[];
  // Plain-English explanation
  explanation: ExplanationReport;
}
