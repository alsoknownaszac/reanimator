/**
 * Recount corpus files with corrected loader
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as XLSX from 'xlsx';
import * as cpexcel from 'xlsx/dist/cpexcel.full.mjs';

XLSX.set_fs(fs);
XLSX.set_cptable(cpexcel);

const nuixDir = 'spike/data/nuix';
let totalFiles = 0;
let xlsFiles = 0;
let xlsxFiles = 0;
let xlsbFiles = 0;
let nonSpreadsheet = 0;
let filesWithFormulas = 0;

const files = fs.readdirSync(nuixDir);

console.log('Recounting corpus files...\n');

for (const file of files) {
  totalFiles++;
  const fullPath = path.join(nuixDir, file);

  try {
    const wb = XLSX.readFile(fullPath, { cellFormula: true });
    const bookType = (wb as any).bookType;

    // Classify
    if (!bookType || bookType === 'undefined') {
      if (wb.SheetNames && wb.SheetNames.length > 0) {
        xlsFiles++;
      } else {
        nonSpreadsheet++;
      }
    } else if (bookType === 'xlsx' || bookType === 'xlsm') {
      xlsxFiles++;
    } else if (bookType === 'xlsb') {
      xlsbFiles++;
    } else if (['biff8', 'biff5', 'biff4', 'biff3', 'biff2', 'xls'].includes(bookType)) {
      xlsFiles++;
    } else {
      nonSpreadsheet++;
    }

    // Check for formulas
    let hasFormulas = false;
    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName];
      if (!sheet) continue;
      for (const addr of Object.keys(sheet)) {
        if (addr.startsWith('!')) continue;
        const cell = sheet[addr];
        if (cell && cell.f) {
          hasFormulas = true;
          break;
        }
      }
      if (hasFormulas) break;
    }

    if (hasFormulas) filesWithFormulas++;
  } catch (e) {
    nonSpreadsheet++;
  }
}

console.log('=== Corrected Counts ===');
console.log(`Total files: ${totalFiles}`);
console.log(`XLS: ${xlsFiles}`);
console.log(`XLSX: ${xlsxFiles}`);
console.log(`XLSB: ${xlsbFiles}`);
console.log(`Non-spreadsheet: ${nonSpreadsheet}`);
console.log(`Files with formulas: ${filesWithFormulas}`);
console.log('');
console.log('Original Task A counts (INCORRECT):');
console.log('  Total: 616, XLS: 608, XLSX: 0, Non-spreadsheet: 8, With formulas: 339');
console.log('');
console.log('Manual scan mentioned 682 files with formulas - that was counting');
console.log('files from BOTH spike/data/enron_xls_repo/nuix/ (git repo, 616 files)');
console.log('AND spike/data/nuix/ (actual extracted corpus). The git repo files');
console.log('are git objects and cannot be read. Only spike/data/nuix/ contains');
console.log('real files.');
