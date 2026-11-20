/**
 * Census library for function extraction and counting
 * Part of Spike 01 - Task B (R2)
 */

export interface FunctionCount {
  name: string;
  cells: number;
  cellsPct: number;
  files: number;
  cumulativePct: number;
}

export interface CensusResult {
  totalCells: number;
  functions: FunctionCount[];
}

/**
 * Strip string literals from a formula before tokenizing
 * Requirement: R2.5 - String literals must not be counted as function names
 */
function stripStringLiterals(formula: string): string {
  // Replace all quoted strings with empty strings
  return formula.replace(/"[^"]*"/g, '""');
}

/**
 * Extract function names from a formula string
 * Strips _xlfn. prefix and uppercases for normalization
 */
function extractFunctionNames(formula: string): string[] {
  // Strip string literals first
  const cleaned = stripStringLiterals(formula);

  // Match function names: uppercase letters followed by optional digits/underscores, then (
  const regex = /\b([A-Z][A-Z0-9_.]*)\s*\(/gi;
  const matches = [...cleaned.matchAll(regex)];

  return matches
    .map((match) => {
      const name = match[1];
      if (!name) return ''; // Should never happen with this regex
      let funcName = name.toUpperCase();
      // Strip _xlfn. prefix (Excel's namespace for newer functions)
      if (funcName.startsWith('_XLFN.')) {
        funcName = funcName.substring(6);
      }
      return funcName;
    })
    .filter((n) => n.length > 0);
}

/**
 * Extract and count functions from a list of formulas
 * Used by tests
 */
export function extractAndCountFunctions(formulas: string[], fileName: string): CensusResult {
  const functionCounts = new Map<string, { cells: number; files: Set<string> }>();

  for (const formula of formulas) {
    const functions = extractFunctionNames(formula);
    for (const funcName of functions) {
      const entry = functionCounts.get(funcName) || { cells: 0, files: new Set<string>() };
      entry.cells++;
      entry.files.add(fileName);
      functionCounts.set(funcName, entry);
    }
  }

  const totalCells = formulas.length;

  // Convert to array and compute percentages
  const functions: FunctionCount[] = Array.from(functionCounts.entries()).map(
    ([name, { cells, files }]) => ({
      name,
      cells,
      cellsPct: (cells / totalCells) * 100,
      files: files.size,
      cumulativePct: 0, // Will be computed next
    }),
  );

  // Sort by cells descending, then compute cumulative %
  functions.sort((a, b) => b.cells - a.cells);

  return computeCumulativePercent(functions, totalCells);
}

/**
 * Compute cumulative percentages for sorted function list
 * Property: cumulative % must be monotonically increasing and ≤100%
 */
export function computeCumulativePercent(
  functions: Array<{ name: string; cells: number; cellsPct?: number; files?: number }>,
  totalCells?: number,
): CensusResult {
  // If totalCells not provided, compute from cells
  const total = totalCells || functions.reduce((sum, f) => sum + f.cells, 0);

  let cumulative = 0;
  const result: FunctionCount[] = functions.map((f) => {
    cumulative += f.cells;
    return {
      name: f.name,
      cells: f.cells,
      cellsPct: f.cellsPct !== undefined ? f.cellsPct : (f.cells / total) * 100,
      files: f.files || 1,
      cumulativePct: (cumulative / total) * 100,
    };
  });

  return {
    totalCells: total,
    functions: result,
  };
}
