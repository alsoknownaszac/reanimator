# Step 02 — Workbook model + SheetJS adapter

**Delivers:** file bytes → pure `Workbook` model, safely. **Est:** 3 h.

## Requirements

- R2.1 THE SYSTEM SHALL define in `src/domain/workbook/` a `Workbook` model: sheets (name, used range), cells (address, value type, value, formula string without "=", cached value), defined names, date system.
- R2.2 `src/adapters/sheetjs/` SHALL be the only module importing `xlsx`; it SHALL call `set_fs` and `set_cptable` (spike finding) and accept bytes, never paths.
- R2.3 WHEN the bytes are not `.xls`/`.xlsx` by magic bytes THE SYSTEM SHALL raise `UNSUPPORTED_FILE_TYPE`; WHEN parsing fails raise `WORKBOOK_UNREADABLE`; WHEN no formula cells exist raise `NO_FORMULAS`.
- R2.4 THE SYSTEM SHALL reject zip archives whose declared uncompressed size exceeds 100 MB (zip-bomb guard) and SHALL NOT evaluate external links or VBA.
- R2.5 THE SYSTEM SHALL build all test workbooks in code (SheetJS) — no corpus files in tests.
- R2.6 **Diagnostic (spike open item):** add `npm run diag:arith` that runs the spike equivalence harness restricted to formula cells with **no function call**, over the local corpus, and prints cells compared / matched / top 10 mismatch signatures. Record the result in the Report and in `docs/evidence/arith-diagnostic.md`. If the match rate is below 95%, list the cause of each top signature. (Diagnostic only; not a gate.)

## Tests

TC-WB-01..05 (each value type, cross-sheet, defined names, date system), TC-WB-06 (magic bytes), TC-WB-07 (zip-bomb), GOLD fixtures builder `test/fixtures/build.ts` with the 5 golden workbooks from plan §6.
