/**
 * HARDCODED_CONSTANT detector
 *
 * Flags numeric literals (excluding 0, 1, -1, 100) in formulas when at least 2
 * neighbouring formulas in the same row or column have the same structure but
 * a cell reference where this one has the literal.
 */
import { tokenize } from '../formula/tokenizer.js';
import type { Workbook } from '../workbook/types.js';
import type { Finding } from './types.js';

export function detectHardcodedConstants(workbook: Workbook): Finding[] {
  const findings: Finding[] = [];

  for (const [sheetName, sheet] of workbook.sheets) {
    // Build a map of cells with formulas
    const formulaCells = new Map<string, { formula: string; row: number; col: number }>();

    for (const [cellRef, cell] of sheet.cells) {
      if (cell.formula) {
        const { row, col } = parseRef(cellRef);
        formulaCells.set(cellRef, { formula: cell.formula, row, col });
      }
    }

    // Check each formula cell
    for (const [cellRef, cellData] of formulaCells) {
      const { formula, row, col } = cellData;

      // Parse and find numeric literals
      const literals = findNumericLiterals(formula);
      if (literals.length === 0) continue;

      // For each literal that isn't a common constant
      for (const literal of literals) {
        if (literal === 0 || literal === 1 || literal === -1 || literal === 100 || literal === 2) {
          continue;
        }

        // Find neighbors in same row or column within 2 cells
        const neighbors: Array<{ ref: string; formula: string; row: number; col: number }> = [];

        for (const [otherRef, otherData] of formulaCells) {
          if (otherRef === cellRef) continue;

          const inRow = otherData.row === row && Math.abs(otherData.col - col) <= 2;
          const inCol = otherData.col === col && Math.abs(otherData.row - row) <= 2;

          if (inRow || inCol) {
            neighbors.push({
              ref: otherRef,
              formula: otherData.formula,
              row: otherData.row,
              col: otherData.col,
            });
          }
        }

        if (neighbors.length < 2) continue;

        // Check if at least 2 neighbors have a cell ref where we have a literal
        // AND the rest of the formula structure is similar
        let matchingNeighbors = 0;
        let referencedCell: string | null = null;

        for (const neighbor of neighbors) {
          if (formulasHaveSameStructure(formula, neighbor.formula)) {
            // Check if neighbor has a cell ref that we don't have
            const neighborRefs = extractCellRefs(neighbor.formula);
            const currentRefs = extractCellRefs(formula);

            // If neighbor has refs we don't, that's a match
            if (neighborRefs.length > currentRefs.length) {
              matchingNeighbors++;
              // Find the ref they have that we don't
              for (const ref of neighborRefs) {
                if (!currentRefs.includes(ref)) {
                  if (!referencedCell) referencedCell = ref;
                  break;
                }
              }
            }
          }
        }

        if (matchingNeighbors >= 2 && referencedCell) {
          findings.push({
            rule: 'HARDCODED_CONSTANT',
            cell: `${sheetName}!${cellRef}`,
            message: `flagged a likely error: ${literal} is typed into the formula while neighbouring formulas reference ${referencedCell}`,
            details: {
              constant: literal,
              nearbyRef: referencedCell,
            },
          });
          break; // Only report once per cell
        }
      }
    }
  }

  return findings;
}

function parseRef(ref: string): { row: number; col: number } {
  const match = ref.match(/^([A-Z]+)(\d+)$/);
  if (!match) throw new Error(`Invalid ref: ${ref}`);

  const colStr = match[1]!;
  const rowStr = match[2]!;

  let col = 0;
  for (let i = 0; i < colStr.length; i++) {
    col = col * 26 + (colStr.charCodeAt(i) - 64);
  }

  return { row: parseInt(rowStr, 10), col };
}

function findNumericLiterals(formula: string): number[] {
  try {
    const tokens = tokenize(formula);
    const literals: number[] = [];

    for (const token of tokens) {
      if (token.type === 'NUMBER') {
        literals.push(Number(token.value));
      }
    }

    return literals;
  } catch {
    return [];
  }
}

function formulasHaveSameStructure(f1: string, f2: string): boolean {
  // Two formulas have same structure if they differ only in
  // having numbers vs cell refs in the same positions
  try {
    const tokens1 = tokenize(f1);
    const tokens2 = tokenize(f2);

    if (tokens1.length !== tokens2.length) return false;

    for (let i = 0; i < tokens1.length; i++) {
      const t1 = tokens1[i]!;
      const t2 = tokens2[i]!;

      // Allow NUMBER <-> CELL_REF substitution
      if (
        (t1.type === 'NUMBER' && t2.type === 'CELL_REF') ||
        (t1.type === 'CELL_REF' && t2.type === 'NUMBER')
      ) {
        continue;
      }

      // Otherwise must match exactly
      if (t1.type !== t2.type || t1.value !== t2.value) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

function extractCellRefs(formula: string): string[] {
  try {
    const tokens = tokenize(formula);
    const refs: string[] = [];

    for (const token of tokens) {
      if (token.type === 'CELL_REF') {
        refs.push(token.value);
      }
    }

    return refs;
  } catch {
    return [];
  }
}
