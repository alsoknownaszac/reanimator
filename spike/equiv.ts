/**
 * Cached-value equivalence script - Task C (R3)
 * Compares Excel cached values with HyperFormula computed values
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { HyperFormula, DetailedCellError } from 'hyperformula';
import * as XLSX from 'xlsx';
import { loadWorkbook } from './lib/loader.js';
import { compareValues, isVolatile, hasExternalRef } from './lib/compare.js';
import type { CellObject } from 'xlsx';

interface EquivOutput {
  source: string;
  processedDate: string;
  hfConfig: Record<string, unknown>;
  filesQualified: number;
  filesProcessed: number;
  cellsCompared: number;
  cellsMatched: number;
  cellsMismatched: number;
  matchRate: number;
  excludedCells: {
    volatile: number;
    custom: number;
    externalRef: number;
    date1904: number;
  };
  byFunction: Array<{
    function: string;
    cells: number;
    matched: number;
    mismatched: number;
    matchRate: number;
  }>;
  topMismatches: Array<{
    formula: string;
    excelVal: string;
    hfVal: string;
    count: number;
  }>;
  hfLoadErrors: Record<string, number>;
}

/**
 * Main equivalence test execution
 */
async function main() {
  const rootDir = path.resolve(import.meta.dirname, '..');
  const corpusDir = path.join(rootDir, 'spike/data');
  const outDir = path.join(rootDir, 'spike/out');
  const censusJsonPath = path.join(outDir, 'census.json');
  const equivalJsonPath = path.join(outDir, 'equiv.json');
  const errorsLogPath = path.join(outDir, 'equiv-errors.log');

  // Read census to get top-40 functions and file coverage
  const census = JSON.parse(fs.readFileSync(censusJsonPath, 'utf-8'));
  const top40Excel = census.functions
    .filter((f: { classification: string }) => f.classification === 'excel')
    .slice(0, 40)
    .map((f: { name: string }) => f.name);

  console.log('Starting cached-value equivalence test...');
  console.log(`Top-40 Excel functions: ${top40Excel.join(', ')}`);

  // Enumerate all files and select those with ≥95% coverage
  const allFiles: string[] = [];
  function walk(dir: string) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === '.git') continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else {
        const ext = path.extname(entry.name).toLowerCase();
        if (ext === '.xls' || ext === '.xlsx' || ext === '.xlsb' || ext === '.xlsm') {
          allFiles.push(fullPath);
        }
      }
    }
  }

  const nuixDir = path.join(corpusDir, 'nuix');
  if (fs.existsSync(nuixDir)) {
    walk(nuixDir);
  } else {
    walk(corpusDir);
  }

  allFiles.sort();

  // Filter files by ≥95% top-40 coverage
  console.log(`Evaluating ${allFiles.length} files for coverage...`);
  const top40Set = new Set(top40Excel);
  const qualifiedFiles: string[] = [];

  for (const filePath of allFiles) {
    try {
      const { formulas } = loadWorkbook(filePath);
      if (formulas.length === 0) continue;

      // Check coverage
      let covered = 0;
      for (const formula of formulas) {
        // Extract function names (simplified)
        const cleaned = formula.replace(/"[^"]*"/g, '""');
        const matches = [...cleaned.matchAll(/\b([A-Z][A-Z0-9_.]*)\s*\(/gi)];
        const funcNames = matches.map((m) => {
          let name = (m[1] || '').toUpperCase();
          if (name.startsWith('_XLFN.')) name = name.substring(6);
          return name;
        });

        // Cell covered if no functions OR all functions in top-40
        if (funcNames.length === 0 || funcNames.every((f) => top40Set.has(f))) {
          covered++;
        }
      }

      const coveragePct = (covered / formulas.length) * 100;
      if (coveragePct >= 95) {
        qualifiedFiles.push(filePath);
      }
    } catch {
      // Skip files that can't be loaded
    }
  }

  console.log(`${qualifiedFiles.length} files qualified with ≥95% top-40 coverage`);

  // Select up to 300 files as specified
  const maxFiles = 300;
  const selectedFiles = qualifiedFiles.slice(0, Math.min(maxFiles, qualifiedFiles.length));
  console.log(`Processing ${selectedFiles.length} files (limit: ${maxFiles})`);

  // Configure HyperFormula for Excel compatibility
  const hfConfig = {
    licenseKey: 'gpl-v3',
    leapYear1900: true,
    nullDate: { year: 1899, month: 12, day: 30 },
    functionArgSeparator: ',',
    caseSensitive: false,
    precisionRounding: 14,
    maxRows: 65536, // .xls format limit
    maxColumns: 256, // .xls format limit
  };

  // Process files
  const errors: string[] = [];
  let cellsCompared = 0;
  let cellsMatched = 0;
  let cellsMismatched = 0;
  const excludedCells = {
    volatile: 0,
    custom: 0,
    externalRef: 0,
    date1904: 0,
  };

  const functionStats = new Map<string, { cells: number; matched: number; mismatched: number }>();
  const mismatchSignatures = new Map<string, number>();
  const hfLoadErrors = new Map<string, number>(); // Track cells HF couldn't load by reason

  for (let i = 0; i < selectedFiles.length; i++) {
    const filePath = selectedFiles[i];
    if (!filePath) continue;
    const fileName = path.basename(filePath);

    if (i % 50 === 0) {
      console.log(`Processing file ${i + 1}/${selectedFiles.length}: ${fileName}`);
    }

    try {
      // Load workbook with SheetJS
      const { workbook, formulas } = loadWorkbook(filePath);

      // Check for 1904 date system
      if (workbook.Workbook?.WBProps?.date1904) {
        // Exclude this file - 1904 date system requires special handling
        excludedCells.date1904 += formulas.length;
        continue;
      }

      // Create HyperFormula instance for this workbook
      const hf = HyperFormula.buildEmpty(hfConfig);

      // Add sheets and cells - load ALL cells (values and formulas) as 2-D arrays
      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet || !sheet['!ref']) continue;

        const range = XLSX.utils.decode_range(sheet['!ref']);
        const rows: (string | number | boolean | null)[][] = [];

        // Build 2-D array covering full range of the sheet
        for (let R = range.s.r; R <= range.e.r; R++) {
          const row: (string | number | boolean | null)[] = [];
          for (let C = range.s.c; C <= range.e.c; C++) {
            const cellAddr = XLSX.utils.encode_cell({ r: R, c: C });
            const cell = sheet[cellAddr] as CellObject;

            if (!cell) {
              row.push(null);
            } else if (cell.f) {
              // Formula cell - prefix with =
              row.push(`=${cell.f}`);
            } else {
              // Value cell - convert Date to serial number, handle undefined
              const val = cell.v;
              if (val instanceof Date) {
                row.push((val.getTime() - new Date(1899, 11, 30).getTime()) / 86400000);
              } else {
                row.push(val ?? null);
              }
            }
          }
          rows.push(row);
        }

        // Add sheet and set its content
        hf.addSheet(sheetName);
        const hfSheetId = hf.getSheetId(sheetName);
        if (hfSheetId !== undefined) {
          try {
            hf.setSheetContent(hfSheetId, rows);
          } catch (error) {
            const errorMsg = error instanceof Error ? error.message : String(error);
            const reason = `setSheetContent error: ${errorMsg}`;
            hfLoadErrors.set(reason, (hfLoadErrors.get(reason) || 0) + 1);
            errors.push(`Error loading sheet ${sheetName} in ${fileName}: ${errorMsg}`);
          }
        }
      }

      // Load defined names
      if (workbook.Workbook?.Names) {
        for (const name of workbook.Workbook.Names) {
          if (name.Name && name.Ref) {
            try {
              hf.addNamedExpression(name.Name, name.Ref);
            } catch {
              // Skip invalid names - HyperFormula may not support all name formats
            }
          }
        }
      }

      // Compare formula cells
      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) continue;

        const hfSheetId = hf.getSheetId(sheetName);
        if (hfSheetId === undefined) continue;

        const cellAddresses = Object.keys(sheet).filter((addr) => addr[0] !== '!');
        for (const addr of cellAddresses) {
          const cell = sheet[addr] as CellObject;
          if (!cell || !cell.f) continue; // Only formula cells

          const formula = `=${cell.f}`;

          // Check exclusions
          if (isVolatile(formula)) {
            excludedCells.volatile++;
            continue;
          }

          if (hasExternalRef(formula)) {
            excludedCells.externalRef++;
            continue;
          }

          // Check for custom functions
          const cleaned = formula.replace(/"[^"]*"/g, '""');
          const matches = [...cleaned.matchAll(/\b([A-Z][A-Z0-9_.]*)\s*\(/gi)];
          const funcNames = matches.map((m) => {
            let name = (m[1] || '').toUpperCase();
            if (name.startsWith('_XLFN.')) name = name.substring(6);
            return name;
          });

          const hasCustom = funcNames.some((f) => !top40Set.has(f));
          if (hasCustom) {
            excludedCells.custom++;
            continue;
          }

          // Parse cell address
          const colMatch = addr.match(/^([A-Z]+)/);
          const rowMatch = addr.match(/([0-9]+)$/);
          if (!colMatch || !rowMatch) continue;

          const col =
            colMatch[1]!.split('').reduce((acc, c) => acc * 26 + c.charCodeAt(0) - 64, 0) - 1;
          const row = parseInt(rowMatch[1]!, 10) - 1;

          // Get cached value from Excel
          let excelVal: number | string | boolean = 0;
          if (cell.v !== undefined) {
            if (cell.v instanceof Date) {
              // Convert Date to Excel serial number
              excelVal = (cell.v.getTime() - new Date(1899, 11, 30).getTime()) / 86400000;
            } else {
              excelVal = cell.v;
            }
          }
          // Normalize cell type ('d' → 'n', 'z' → 'n')
          let excelType: 'n' | 's' | 'b' | 'e' = 'n';
          if (cell.t === 's') excelType = 's';
          else if (cell.t === 'b') excelType = 'b';
          else if (cell.t === 'e') excelType = 'e';
          else excelType = 'n'; // Default to numeric for 'n', 'd', 'z'

          // Get computed value from HyperFormula
          const hfVal = hf.getCellValue({ sheet: hfSheetId, col, row });

          // Convert HyperFormula errors and nulls to appropriate values
          let hfValNormalized: number | string | boolean;
          if (hfVal === null) {
            hfValNormalized = 0; // HyperFormula returns null for empty cells
          } else if (typeof hfVal === 'object' && hfVal !== null && 'type' in hfVal) {
            hfValNormalized = (hfVal as DetailedCellError).value || '#ERROR!';
          } else {
            hfValNormalized = hfVal;
          }

          // Compare
          const result = compareValues(excelVal, hfValNormalized, excelType);
          cellsCompared++;

          if (result === 'match') {
            cellsMatched++;
          } else {
            cellsMismatched++;

            // Record mismatch signature
            const sig = `${formula} | Excel: ${excelVal} | HF: ${hfValNormalized}`;
            mismatchSignatures.set(sig, (mismatchSignatures.get(sig) || 0) + 1);
          }

          // Track by function
          for (const funcName of funcNames) {
            const stats = functionStats.get(funcName) || { cells: 0, matched: 0, mismatched: 0 };
            stats.cells++;
            if (result === 'match') stats.matched++;
            else stats.mismatched++;
            functionStats.set(funcName, stats);
          }
        }
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      errors.push(`Error processing ${fileName}: ${errorMsg}`);
    }
  }

  // Write errors log
  if (errors.length > 0) {
    fs.writeFileSync(errorsLogPath, errors.join('\n'), 'utf-8');
    console.log(`Logged ${errors.length} errors to ${errorsLogPath}`);
  }

  // Build output
  const byFunction = Array.from(functionStats.entries())
    .map(([name, stats]) => ({
      function: name,
      cells: stats.cells,
      matched: stats.matched,
      mismatched: stats.mismatched,
      matchRate: stats.cells > 0 ? (stats.matched / stats.cells) * 100 : 0,
    }))
    .sort((a, b) => b.cells - a.cells)
    .slice(0, 20);

  const topMismatches = Array.from(mismatchSignatures.entries())
    .map(([sig, count]) => {
      const parts = sig.split(' | ');
      return {
        formula: parts[0] || '',
        excelVal: (parts[1] || '').replace('Excel: ', ''),
        hfVal: (parts[2] || '').replace('HF: ', ''),
        count,
      };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);

  const equivOutput: EquivOutput = {
    source: census.source,
    processedDate: new Date().toISOString(),
    hfConfig,
    filesQualified: qualifiedFiles.length,
    filesProcessed: selectedFiles.length,
    cellsCompared,
    cellsMatched,
    cellsMismatched,
    matchRate: cellsCompared > 0 ? (cellsMatched / cellsCompared) * 100 : 0,
    excludedCells,
    byFunction,
    topMismatches,
    hfLoadErrors: Object.fromEntries(hfLoadErrors),
  };

  // Write JSON
  fs.writeFileSync(equivalJsonPath, JSON.stringify(equivOutput, null, 2), 'utf-8');
  console.log(`Wrote equiv.json to ${equivalJsonPath}`);

  // Console summary
  console.log('\n=== Equivalence Test Results ===');
  console.log(`Files qualified: ${equivOutput.filesQualified}`);
  console.log(`Files processed: ${equivOutput.filesProcessed}`);
  console.log(`Cells compared: ${equivOutput.cellsCompared.toLocaleString()}`);
  console.log(`Cells matched: ${equivOutput.cellsMatched.toLocaleString()}`);
  console.log(`Cells mismatched: ${equivOutput.cellsMismatched.toLocaleString()}`);
  console.log(`Match rate: ${equivOutput.matchRate.toFixed(2)}%`);
  console.log('\nExcluded cells:');
  console.log(`  Volatile functions: ${equivOutput.excludedCells.volatile}`);
  console.log(`  Custom functions: ${equivOutput.excludedCells.custom}`);
  console.log(`  External references: ${equivOutput.excludedCells.externalRef}`);
  console.log(`  1904 date system: ${equivOutput.excludedCells.date1904}`);
  if (Object.keys(equivOutput.hfLoadErrors).length > 0) {
    console.log('\nHyperFormula load errors:');
    for (const [reason, count] of Object.entries(equivOutput.hfLoadErrors)) {
      console.log(`  ${reason}: ${count}`);
    }
  }
  console.log('\nEquivalence test complete!');
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
