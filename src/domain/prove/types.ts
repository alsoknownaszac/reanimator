/**
 * Proof engine types
 */

export interface ProofResult {
  reproduced: {
    cells: number; // Matched supported formula cells
    of: number; // Total formula cells in workbook
  };
  breakdown: {
    formulaCells: number; // Total formula cells
    supported: number; // Formulas we can compile
    unsupported: number; // Formulas with unsupported functions
    dependentOnUnsupported: number; // Supported formulas that depend on unsupported ones
    matched: number; // Supported formulas that matched cached value
    mismatched: number; // Supported formulas that didn't match
  };
  mismatches: MismatchDetail[]; // Sorted by sheet index, row, column
  versions: {
    reanimator: string;
    hyperformula: string;
  };
  scenario: null; // Filled in by Step 05b-2
}

export interface MismatchDetail {
  cell: string; // Address like "Sheet1!A1"
  formula: string;
  ours: unknown;
  cached: unknown;
}
