import * as fs from 'fs';
import * as path from 'path';
import { loadWorkbook } from './lib/loader.js';

const corpusDir = 'spike/data/nuix';
const files: string[] = [];

function walk(dir: string) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '.git') continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
    } else {
      const ext = path.extname(entry.name).toLowerCase();
      if (ext === '.xls' || ext === '.xlsx') {
        files.push(fullPath);
      }
    }
  }
}

walk(corpusDir);

let date1904Count = 0;
const date1904Files: string[] = [];

for (const filePath of files) {
  try {
    const { workbook } = loadWorkbook(filePath);
    const is1904 = workbook.Workbook?.WBProps?.date1904;
    if (is1904) {
      date1904Count++;
      date1904Files.push(path.basename(filePath));
      if (date1904Files.length <= 3) {
        console.log('1904 file:', path.basename(filePath), 'property:', is1904);
      }
    }
  } catch {
    // Skip unloadable files
  }
}

console.log('\nTotal 1904 files:', date1904Count);
console.log('Total files checked:', files.length);
