import * as XLSX from 'xlsx';

export type FileType = 'XLSX' | 'XLS' | 'XLSB' | 'non-spreadsheet';

const SPREADSHEET_TYPES = [
  'xlsx',
  'xlsb',
  'xls',
  'xlsm',
  'biff8',
  'biff5',
  'biff4',
  'biff3',
  'biff2',
];

const NON_SPREADSHEET_TYPES = ['csv', 'txt', 'html', 'sylk', 'dif', 'prn'];

export function classifyFile(path: string): FileType {
  try {
    const workbook = XLSX.readFile(path);
    const bookType = (workbook as any).bookType;

    // If bookType is undefined but we have sheets, treat as XLS
    if (!bookType || bookType === 'undefined') {
      if (workbook.SheetNames && workbook.SheetNames.length > 0) {
        return 'XLS';
      }
      return 'non-spreadsheet';
    }

    if (NON_SPREADSHEET_TYPES.includes(bookType)) {
      return 'non-spreadsheet';
    }

    // Map SheetJS bookType to our classification
    if (bookType === 'xlsx' || bookType === 'xlsm') {
      return 'XLSX';
    } else if (bookType === 'xlsb') {
      return 'XLSB';
    } else if (SPREADSHEET_TYPES.includes(bookType)) {
      return 'XLS';
    }

    // Default to non-spreadsheet for unknown types
    return 'non-spreadsheet';
  } catch (error) {
    // If we can't read the file, classify as non-spreadsheet
    return 'non-spreadsheet';
  }
}

export function hasFormulas(path: string): boolean {
  try {
    const workbook = XLSX.readFile(path, { cellFormula: true });
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      for (const cellAddress in sheet) {
        if (cellAddress[0] === '!') continue; // Skip special properties
        const cell = sheet[cellAddress];
        if (cell && cell.f) {
          return true; // Found a formula
        }
      }
    }
    return false;
  } catch (error) {
    return false;
  }
}
