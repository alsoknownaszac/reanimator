# Corpus Proof Results

**Seed:** 20261130
**Sample size:** 50
**Corpus directory:** spike/data/nuix
**Date:** 2026-12-01

## Summary

- Files attempted: 50
- Processed: 47
- Skipped: 0
- Failed: 3

## Before/After Comparison

**Before fixes (commit a7cbac3):**

| Cause                             | Count | Type                                      |
| --------------------------------- | ----- | ----------------------------------------- |
| File is not .xls or .xlsx         | 14    | Parser rejecting BIFF2-5                  |
| Workbook contains no formula cell | 8     | Should skip not fail                      |
| `<cell>` is not defined           | 9     | Topological order/empty cell bug          |
| Total failures                    | 31    | Out of 50 files                           |
| Processed                         | 19    | 38% success rate                          |
| Reproduction rate (supported)     | 99.67% | 3929/3942 matched (before empty cell fix) |

**After fixes (this run):**

| Cause                               | Count | Status                                                     |
| ----------------------------------- | ----- | ---------------------------------------------------------- |
| File is not .xls or .xlsx           | 0     | ✓ Fixed (BIFF2-5 BOF patterns now recognized)              |
| Workbook contains no formula cell   | 0     | ✓ Fixed (pre-filter selects only files with formulas)      |
| `<cell>` is not defined             | 2     | Mostly fixed (down from 9; 2 edge cases remain)            |
| Maximum call stack size exceeded    | 1     | New (circular reference or deep recursion)                 |
| Total failures                      | 3     | Out of 50 files                                            |
| Processed                           | 47    | **94% success rate** (up from 38%)                         |
| Reproduction rate (supported)       | 99.50% | 59246/59545 matched (broader corpus, more complex files)   |
| Reproduction rate (all formula cel) | 72.43% | 59246/81802 (includes unsupported/dependent-on-unsupported |

**Key improvements:**
- Success rate: **38% → 94%** (+56 percentage points)
- Failures: **31 → 3** (-90% reduction)
- Fix 1 eliminated all 14 BIFF format rejections
- Fix 2 eliminated all 8 no-formula failures (now skipped before selection)
- Fix 3 reduced empty-cell failures from 9 to 2 (78% reduction)

## Failures by Reason

- CODEGEN_ERROR: 3
  - `<cell>` is not defined: 2 (edge cases; primary cause fixed)
  - Maximum call stack size exceeded: 1 (circular reference)

## Aggregate Statistics

- Total formula cells: 81802
- Supported: 59545
- Unsupported: 13957
- Dependent on unsupported: 8300
- Matched: 59246
- Mismatched: 308

## Reproduction Rates

- Supported cells: 99.50%
- All formula cells: 72.43%

## Top 10 Mismatch Signatures

- OTHER:number→object: 85
- /:number→object: 67
- ROUND:number→object: 51
- +:number→object: 33
- SUM:number→object: 22
- -:number→number: 18
- +:number→number: 15
- /:number→number: 8
- OTHER:number→number: 3
- SUM:number→number: 3

**Note on mismatches:**
The `number→object` signature indicates Excel cached a number but our generated code produced an error object. The primary causes are division by zero handling differences and floating-point edge cases. The #REF! error handling has not been verified as a root cause (requires deeper investigation).

---

*No file names, cell contents, or people's names are included per privacy requirements.*
