/**
 * Workbook loader using SheetJS
 * Part of Spike 01 - Task B (R2)
 */

import * as fs from 'node:fs';
import * as XLSX from 'xlsx';
import * as cpexcel from 'xlsx/dist/cpexcel.full.mjs';

// Required for ESM: explicitly set filesystem and codepage table
XLSX.set_fs(fs);
XLSX.set_cptable(cpexcel);

export interface LoadedWorkbook {
  workbook: XLSX.WorkBook;
  formulas: string[];
  filePath: string;
}

/**
 * Load a workbook file with SheetJS
 * Extracts all formula strings from all sheets
 */
export function loadWorkbook(filePath: string): LoadedWorkbook {
  const workbook = XLSX.readFile(filePath, {
    cellFormula: true, // Parse formulas
    cellNF: true, // Parse number formats
  });

  const formulas: string[] = [];

  // Iterate through all sheets
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    // Iterate through all cells in the sheet
    for (const cellAddress of Object.keys(sheet)) {
      // Skip non-cell properties (like !ref, !margins, etc.)
      if (cellAddress.startsWith('!')) continue;

      const cell = sheet[cellAddress];
      if (cell && cell.f) {
        // Cell has a formula
        formulas.push(cell.f);
      }
    }
  }

  return {
    workbook,
    formulas,
    filePath,
  };
}

/**
 * Check if a file has at least one formula
 * Quick scan without extracting all formulas
 */
export function hasFormulas(filePath: string): boolean {
  try {
    const workbook = XLSX.readFile(filePath, {
      cellFormula: true,
    });

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;

      for (const cellAddress of Object.keys(sheet)) {
        if (cellAddress.startsWith('!')) continue;
        const cell = sheet[cellAddress];
        if (cell && cell.f) {
          return true; // Found at least one formula
        }
      }
    }

    return false;
  } catch (error) {
    // If we can't parse the file, treat as no formulas
    return false;
  }
}
