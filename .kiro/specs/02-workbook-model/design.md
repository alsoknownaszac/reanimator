# Step 02 Design: Workbook model + SheetJS adapter

## Overview

This step creates the domain model for workbooks and a safe SheetJS adapter that transforms file bytes into our pure model. The design separates concerns: domain models have no I/O dependencies, and the adapter is the single point of xlsx library integration.

## Architecture

```
src/
  domain/
    workbook/
      types.ts              Core Workbook types (pure data)
      builder.ts            Helper to build Workbook from parsed data
  adapters/
    sheetjs/
      parser.ts             xlsx integration, magic byte check, zip-bomb guard
      index.ts              Public API: parseWorkbook(bytes)

test/
  fixtures/
    build.ts                Golden workbook builders (GOLD-01..05)
  unit/
    workbook/
      types.test.ts         TC-WB-01..05
      parser.test.ts        TC-WB-06, TC-WB-07

scripts/
  diag-arith.ts             R2.6 arithmetic diagnostic
```

## Domain Model (R2.1)

```typescript
// src/domain/workbook/types.ts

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
```

## SheetJS Adapter (R2.2, R2.3, R2.4)

```typescript
// src/adapters/sheetjs/parser.ts

import * as XLSX from 'xlsx';
import { DomainError } from '../../http/schemas/errors.js';
import type { Workbook } from '../../domain/workbook/types.js';

// Magic bytes for Excel files
const XLSX_MAGIC = [0x50, 0x4b, 0x03, 0x04]; // ZIP (xlsx)
const XLS_MAGIC = [0xd0, 0xcf, 0x11, 0xe0]; // OLE (xls)

export function parseWorkbook(bytes: Buffer): Workbook {
  // R2.3: Magic byte check
  if (!hasValidMagicBytes(bytes)) {
    throw new DomainError('UNSUPPORTED_FILE_TYPE', 'File is not .xls or .xlsx');
  }

  // R2.4: Zip-bomb guard (check declared uncompressed size)
  if (isZipBomb(bytes)) {
    throw new DomainError('WORKBOOK_UNREADABLE', 'Archive exceeds 100 MB uncompressed');
  }

  // R2.2: Call set_fs and set_cptable (spike finding)
  XLSX.set_fs(null);
  XLSX.set_cptable(null);

  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(bytes, {
      type: 'buffer',
      cellFormula: true,
      cellStyles: false,
      sheetStubs: false,
      bookVBA: false, // R2.4: Do not evaluate VBA
    });
  } catch (error) {
    throw new DomainError('WORKBOOK_UNREADABLE', 'Failed to parse workbook');
  }

  // Build domain model
  const workbook = buildWorkbookModel(wb);

  // R2.3: Check for formulas
  if (workbook.formulaCellCount === 0) {
    throw new DomainError('NO_FORMULAS', 'Workbook contains no formula cells');
  }

  return workbook;
}
```

## Test Strategy

### TC-WB-01..05: Domain model tests

- Number, string, boolean, error, blank value types
- Cross-sheet references
- Defined names
- Date system detection (1900 vs 1904)
- Formula extraction (without "=" prefix)

### TC-WB-06: Magic byte validation

- Valid xlsx/xls → parses
- PDF, CSV, random bytes → UNSUPPORTED_FILE_TYPE

### TC-WB-07: Zip-bomb guard

- File with >100MB declared size → WORKBOOK_UNREADABLE

### GOLD Fixtures (R2.5)

Built programmatically with SheetJS:

1. **GOLD-01**: Pricing model (SUM, IF, ROUND)
2. **GOLD-02**: Loan schedule (PMT, PV)
3. **GOLD-03**: Payroll (AVERAGE, SUMIF)
4. **GOLD-04**: Error cases (planted errors for detectors)
5. **GOLD-05**: Unsupported (array formulas, XNPV)

## Arithmetic Diagnostic (R2.6)

```typescript
// scripts/diag-arith.ts
// Time-boxed to 30 minutes

// Reuses spike/lib/loader.ts and spike/lib/compare.ts
// Filters to formulas with NO function calls (arithmetic/references only)
// Runs over spike/data/nuix/*.xls
// Outputs:
// - Cells compared
// - Cells matched
// - Match rate %
// - Top 10 mismatch signatures with counts
// Writes to docs/evidence/arith-diagnostic.md
```

Match rate < 95% → investigate top signatures and document causes.

## Acceptance Criteria

- [ ] All TC-WB tests pass
- [ ] GOLD fixtures build successfully
- [ ] Magic byte check rejects invalid files
- [ ] Zip-bomb guard works
- [ ] Arithmetic diagnostic completes (or times out at 30min with partial results)
- [ ] Full gate passes
- [ ] docs/evidence/arith-diagnostic.md created
