/**
 * Pure workbook domain model - no I/O, no framework dependencies
 */

export type CellValueType = 'number' | 'string' | 'boolean' | 'error' | 'blank';

export interface CellAddress {
  sheet: string;
  row: number; // 1-indexed
  col: number; // 1-indexed (A=1, B=2, ...)
  address: string; // "Sheet1!A1" format
}

export interface Cell {
  address: CellAddress;
  valueType: CellValueType;
  value: number | string | boolean | null;
  formula?: string; // Without "=" prefix
  cachedValue?: number | string | boolean | null;
  numberFormat?: string; // Excel number format code, when not "General" (display only)
}

export interface Sheet {
  name: string;
  usedRange: {
    startRow: number;
    startCol: number;
    endRow: number;
    endCol: number;
  };
  cells: Map<string, Cell>; // Key: "A1", "B2", etc.
}

export interface DefinedName {
  name: string;
  formula: string; // E.g., "Sheet1!$A$1:$A$10"
  scope?: string; // Sheet name or undefined for workbook-level
}

export type DateSystem = '1900' | '1904';

export interface Workbook {
  sheets: Map<string, Sheet>;
  definedNames: DefinedName[];
  dateSystem: DateSystem;
  formulaCellCount: number;
}
