/**
 * SheetJS adapter - only module importing xlsx
 * Transforms file bytes into pure Workbook domain model
 */
import * as XLSX from 'xlsx';
import { DomainError } from '../../http/schemas/errors.js';
import type {
  Workbook,
  Sheet,
  Cell,
  CellAddress,
  CellValueType,
  DefinedName,
  DateSystem,
} from '../../domain/workbook/types.js';

// Magic bytes for Excel files
const XLSX_MAGIC = [0x50, 0x4b, 0x03, 0x04]; // ZIP (xlsx)
const XLS_MAGIC = [0xd0, 0xcf, 0x11, 0xe0]; // OLE (xls BIFF8)
// BIFF2-BIFF5 formats start with BOF record (not OLE-wrapped)
// BOF record types: 0x09 0x00 (BIFF2), 0x09 0x02 (BIFF3), 0x09 0x04 (BIFF4), 0x09 0x08 (BIFF5)
const BIFF_BOF_PATTERNS = [
  [0x09, 0x00], // BIFF2
  [0x09, 0x02], // BIFF3
  [0x09, 0x04], // BIFF4
  [0x09, 0x08], // BIFF5
];

function hasValidMagicBytes(bytes: Buffer): boolean {
  if (bytes.length < 4) return false;

  // Check for xlsx (ZIP)
  if (
    bytes[0] === XLSX_MAGIC[0] &&
    bytes[1] === XLSX_MAGIC[1] &&
    bytes[2] === XLSX_MAGIC[2] &&
    bytes[3] === XLSX_MAGIC[3]
  ) {
    return true;
  }

  // Check for xls BIFF8 (OLE)
  if (
    bytes[0] === XLS_MAGIC[0] &&
    bytes[1] === XLS_MAGIC[1] &&
    bytes[2] === XLS_MAGIC[2] &&
    bytes[3] === XLS_MAGIC[3]
  ) {
    return true;
  }

  // Check for BIFF2-BIFF5 (BOF record at start)
  if (bytes.length >= 2) {
    for (const pattern of BIFF_BOF_PATTERNS) {
      if (bytes[0] === pattern[0] && bytes[1] === pattern[1]) {
        return true;
      }
    }
  }

  return false;
}

function checkZipBomb(bytes: Buffer): { isBomb: boolean; details?: string } {
  // Only check ZIP files (xlsx)
  if (bytes.length < 4) return { isBomb: false };
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
    return { isBomb: false };
  }

  const MAX_UNCOMPRESSED = 100 * 1024 * 1024; // 100 MB

  try {
    // Find End of Central Directory Record (EOCD)
    // Signature: 0x50 0x4B 0x05 0x06
    // EOCD is at the end of the file, before optional comment
    // Max comment length is 65535, so search last 65KB
    const searchStart = Math.max(0, bytes.length - 65 * 1024);
    let eocdOffset = -1;

    for (let i = bytes.length - 22; i >= searchStart; i--) {
      if (
        bytes[i] === 0x50 &&
        bytes[i + 1] === 0x4b &&
        bytes[i + 2] === 0x05 &&
        bytes[i + 3] === 0x06
      ) {
        eocdOffset = i;
        break;
      }
    }

    if (eocdOffset === -1) {
      // Could not find EOCD - not a valid ZIP
      return { isBomb: false };
    }

    // Read EOCD fields
    // Offset 8-9: Total number of central directory entries
    // Offset 10-13: Size of central directory
    // Offset 16-17: Central directory offset
    const totalEntries = bytes.readUInt16LE(eocdOffset + 10);
    const cdSize = bytes.readUInt32LE(eocdOffset + 12);
    const cdOffset = bytes.readUInt32LE(eocdOffset + 16);

    if (cdOffset + cdSize > bytes.length) {
      // Malformed ZIP
      return { isBomb: false };
    }

    // Parse central directory entries to sum uncompressed sizes
    let totalUncompressed = 0;
    let currentOffset = cdOffset;

    for (let i = 0; i < totalEntries; i++) {
      if (currentOffset + 46 > bytes.length) break;

      // Central directory file header signature: 0x50 0x4B 0x01 0x02
      if (
        bytes[currentOffset] !== 0x50 ||
        bytes[currentOffset + 1] !== 0x4b ||
        bytes[currentOffset + 2] !== 0x01 ||
        bytes[currentOffset + 3] !== 0x02
      ) {
        break; // Invalid entry
      }

      // Offset 24-27: Uncompressed size
      const uncompressedSize = bytes.readUInt32LE(currentOffset + 24);
      totalUncompressed += uncompressedSize;

      // Early exit if already over limit
      if (totalUncompressed > MAX_UNCOMPRESSED) {
        return {
          isBomb: true,
          details: `ZIP_TOO_LARGE: Uncompressed size ${(totalUncompressed / 1024 / 1024).toFixed(1)} MB exceeds 100 MB limit`,
        };
      }

      // Offset 28-29: File name length
      // Offset 30-31: Extra field length
      // Offset 32-33: File comment length
      const fileNameLen = bytes.readUInt16LE(currentOffset + 28);
      const extraLen = bytes.readUInt16LE(currentOffset + 30);
      const commentLen = bytes.readUInt16LE(currentOffset + 32);

      // Move to next entry (46 is the fixed header size)
      currentOffset += 46 + fileNameLen + extraLen + commentLen;
    }

    return { isBomb: false };
  } catch (error) {
    // If parsing fails, be conservative and don't block
    return { isBomb: false };
  }
}

function determineCellValueType(cell: XLSX.CellObject): CellValueType {
  if (!cell || cell.t === undefined) return 'blank';

  switch (cell.t) {
    case 'n':
      return 'number';
    case 's':
      return 'string';
    case 'b':
      return 'boolean';
    case 'e':
      return 'error';
    case 'z':
      return 'blank';
    default:
      return 'blank';
  }
}

function getCellValue(cell: XLSX.CellObject): number | string | boolean | null {
  if (!cell || cell.v === undefined) return null;
  if (cell.v instanceof Date) return cell.v.getTime();
  return cell.v;
}

function parseAddress(cellRef: string, sheetName: string): CellAddress {
  const decoded = XLSX.utils.decode_cell(cellRef);
  return {
    sheet: sheetName,
    row: decoded.r + 1, // Convert to 1-indexed
    col: decoded.c + 1, // Convert to 1-indexed
    address: `${sheetName}!${cellRef}`,
  };
}

function buildSheet(ws: XLSX.WorkSheet, sheetName: string): Sheet {
  const cells = new Map<string, Cell>();
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');

  for (let R = range.s.r; R <= range.e.r; R++) {
    for (let C = range.s.c; C <= range.e.c; C++) {
      const cellRef = XLSX.utils.encode_cell({ r: R, c: C });
      const xlsxCell = ws[cellRef];

      if (!xlsxCell) continue;

      const cell: Cell = {
        address: parseAddress(cellRef, sheetName),
        valueType: determineCellValueType(xlsxCell),
        value: getCellValue(xlsxCell),
      };

      // Number format (display only)
      if (typeof xlsxCell.z === 'string' && xlsxCell.z !== 'General') {
        cell.numberFormat = xlsxCell.z;
      }

      // Extract formula (without "=" prefix)
      if (xlsxCell.f) {
        cell.formula = xlsxCell.f;
        cell.cachedValue = xlsxCell.v;
      }

      cells.set(cellRef, cell);
    }
  }

  return {
    name: sheetName,
    usedRange: {
      startRow: range.s.r + 1,
      startCol: range.s.c + 1,
      endRow: range.e.r + 1,
      endCol: range.e.c + 1,
    },
    cells,
  };
}

export function parseWorkbook(bytes: Buffer): Workbook {
  // R2.3: Magic byte check
  if (!hasValidMagicBytes(bytes)) {
    throw new DomainError('UNSUPPORTED_FILE_TYPE', 'File is not .xls or .xlsx', 415);
  }

  // R2.4: Zip-bomb guard
  const zipCheck = checkZipBomb(bytes);
  if (zipCheck.isBomb) {
    throw new DomainError('WORKBOOK_UNREADABLE', zipCheck.details || 'Archive too large', 422);
  }

  // R2.2: Don't disable fs/cptable - needed for XLS support
  // XLSX.set_fs(undefined as any);
  // XLSX.set_cptable(undefined as any);

  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(bytes, {
      type: 'buffer',
      cellFormula: true,
      cellNF: true, // keep number formats (display only: dates, %, currency)
      cellStyles: false,
      sheetStubs: false,
      bookVBA: false, // R2.4: Do not evaluate VBA
    });
  } catch (error) {
    throw new DomainError('WORKBOOK_UNREADABLE', 'Failed to parse workbook', 422);
  }

  // Verify bookType is a supported Excel format
  const supportedBookTypes = ['biff2', 'biff3', 'biff4', 'biff5', 'biff8', 'xlsx', 'xlsb', 'xlsm'];
  if (wb.bookType && !supportedBookTypes.includes(wb.bookType)) {
    throw new DomainError(
      'UNSUPPORTED_FILE_TYPE',
      `File format ${wb.bookType} is not supported`,
      415,
    );
  }

  // Build domain model
  const sheets = new Map<string, Sheet>();
  let formulaCellCount = 0;

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;

    const sheet = buildSheet(ws, sheetName);
    sheets.set(sheetName, sheet);

    // Count formula cells
    for (const cell of sheet.cells.values()) {
      if (cell.formula) {
        formulaCellCount++;
      }
    }
  }

  // Parse defined names
  const definedNames: DefinedName[] = [];
  if (wb.Workbook?.Names) {
    for (const name of wb.Workbook.Names) {
      if (name.Name && name.Ref) {
        const defName: DefinedName = {
          name: name.Name,
          formula: name.Ref,
        };
        if (name.Sheet !== undefined) {
          const sheetName = wb.SheetNames[name.Sheet];
          if (sheetName !== undefined) {
            defName.scope = sheetName;
          }
        }
        definedNames.push(defName);
      }
    }
  }

  // Detect date system
  const dateSystem: DateSystem = wb.Workbook?.WBProps?.date1904 ? '1904' : '1900';

  const workbook: Workbook = {
    sheets,
    definedNames,
    dateSystem,
    formulaCellCount,
  };

  // R2.3: Check for formulas
  if (workbook.formulaCellCount === 0) {
    throw new DomainError('NO_FORMULAS', 'Workbook contains no formula cells', 422);
  }

  return workbook;
}
