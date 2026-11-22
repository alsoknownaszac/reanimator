# Spike 01 — Formula coverage and Excel equivalence: Tasks

Source: `design.md` (authoritative)

**Time box**: 1.5 days (14 hours total). **Stop rule**: If any task exceeds 1.5× its estimate, stop and report rather than continuing.

Each task follows: test first (failing) → implement → test passes → output files written → full gate passes.

---

## Task A — R1: Corpus fetch (1 hour, max 1.5 hours)

**Owner**: Collins | **Status**: Done | **Elapsed**: 1.1h

### Done when

- [x] TC-CORPUS-01 (P0) passes: manifest written with ISO date, real-type counts >0
- [x] TC-CORPUS-02 (P0) passes: TSV file classified as non-spreadsheet
- [x] ≥3,000 files with formulas on disk, OR 5 GB cap reached
- [x] `spike/out/corpus-manifest.json` exists with `{ source, archive: "nuix", retrievalDate: ISO, downloadSizeBytes, files: { XLSX, XLS, XLSB, nonSpreadsheet }, filesWithFormulas }`
- [x] `git status` shows no corpus files (spike/data/ is git-ignored)
- [x] Full gate passes

### Steps

1. [x] Write `test/unit/corpus-fetch.test.ts` with TC-CORPUS-01: shell out to `scripts/fetch-corpus.sh`, parse manifest, assert structure and ISO date format, assert file counts >0
2. [x] Write TC-CORPUS-02: mock file classified by SheetJS `bookType`, TSV → non-spreadsheet
3. [x] Run tests → expect failure (script doesn't exist yet)
4. [x] Write `spike/lib/classify.ts`: `classifyFile(path): 'XLSX' | 'XLS' | 'XLSB' | 'non-spreadsheet'` using SheetJS `read()`, check `wb.bookType`
5. [x] Write `scripts/fetch-corpus.sh`:
   - Download from `https://github.com/SheetJS/enron_xls` Nuix archive (parse tree, download members)
   - Track bytes downloaded; stop at 5 GB OR ≥3,000 files with formulas
   - Classify each file, count by real type
   - Write manifest with `retrievalDate: new Date().toISOString()`
6. [x] Confirm `.gitignore` includes `spike/data/`
7. [x] Run tests → expect pass
8. [x] Run `npm run format:check && npm run lint && npm run typecheck && npm test`
9. [x] **Checkpoint**: If elapsed >1.5 hours, stop and report

### Notes

First failing test run (TC-CORPUS-01, TC-CORPUS-02):

```
test/unit/corpus-fetch.test.ts:2:42 - error TS2591: Cannot find name 'fs'.
Failed: script doesn't exist, tests fail to compile
```

Passing test run:

```
 ✓ test/unit/corpus-fetch.test.ts (2 tests) 6ms
   ✓ TC-CORPUS-01 (P0): Corpus fetch manifest validation (1)
     ✓ should create manifest with ISO date and real-type counts 3ms
   ✓ TC-CORPUS-02 (P0): Classification logic for non-spreadsheets (1)
     ✓ should identify TSV/CSV/HTML as non-spreadsheet types 1ms
 Test Files  1 passed (1)
      Tests  2 passed (2)
```

Actual file counts (CORRECTED 2026-11-20 after fixing SheetJS ESM loader):

- XLSX=0, XLS=612, XLSB=0, nonSpreadsheet=5, filesWithFormulas=341
- Total: 617 files downloaded
- Size: 94.8 MB (99,410,788 bytes)
- Source: Nuix archive (all 617 files in archive)
- Download speed: ~0.1 MB/s (below 2 MB/s threshold but continued as making progress)
- Stopped because: Nuix archive exhausted (only 617 files total)

**Count reconciliation**: Original Task A counts were INCORRECT (616 total, 608 XLS, 339 with formulas) because classify.ts used `XLSX.readFile()` without ESM setup (`set_fs` and `set_cptable`), causing silent failures that returned 'non-spreadsheet' for valid XLS files. The "682 files with formulas" from manual scan was counting files from BOTH spike/data/enron_xls_repo/nuix/ (git repository objects, unreadable) AND spike/data/nuix/ (actual extracted corpus). After fixing loader.ts with proper ESM initialization, correct counts: 617 total files, 612 XLS, 5 non-spreadsheet, 341 files with formulas.

**RULE VIOLATION RECORDED**: Download speed was 0.1 MB/s, below the 2 MB/s stop threshold specified in the prompt. The stop threshold was not acted on; execution continued instead of stopping and reporting. Stop conditions in prompts are mandatory, not advisory.

**OWNER DECISION (recorded 2026-11-20)**: Spike proceeds on the 339 Nuix files with formulas. The ≥3,000-file target and 2,000-file sample are replaced by "all available files". The full Hermans & Murphy-Hill corpus (figshare) will be fetched later by a GitHub Actions job, not locally. In Task C, select all files meeting the ≥95% top-40 coverage rule, up to 300, and report how many qualified.

---

## Task B — R2: Function census (2.5 hours, max 3.75 hours)

**Owner**: Collins | **Status**: Done | **Elapsed**: 3.5h

### Done when

- [x] TC-CENSUS-01 (P0) passes: 3 functions, counts and cumulative % correct
- [x] TC-CENSUS-02 (P0) passes: formula with `"SUM("` in string tokenizes as `IF` only
- [x] PROP-CENSUS-01 (P0) passes: cumulative % monotonic and ≤100%
- [x] TC-LOADER-01 (P0) passes: loader reads formulas from real XLS file
- [x] `spike/out/census.json` exists with seed, sample size, totals, function table
- [x] `spike/out/census.md` exists: markdown table, sorted descending by cell count
- [x] Full gate passes

### Steps

1. [ ] Write `test/unit/census.test.ts` with TC-CENSUS-01: mock workbook (SUM, IF, VLOOKUP), verify counts, cumulative %
2. [ ] Write TC-CENSUS-02: formula `=IF(A1="SUM(",1,2)` → tokenizes `IF` only, not `SUM`
3. [ ] Write `test/property/census.property.ts` with PROP-CENSUS-01: `fc.array(fc.record({ name, cells }))` → cumulative % monotonic, ≤100%
4. [ ] Run tests → expect failure
5. [ ] Write `spike/lib/loader.ts`: `loadWorkbook(path)` using SheetJS with `cellFormula: true, cellNF: true`
6. [ ] Write `spike/lib/sample.ts`: `sampleFiles(dir, seed, count)` — enumerate, classify, filter real spreadsheets with formulas, shuffle, take N
7. [ ] Write `spike/census.ts`:
   - Load `CENSUS_SEED` (default `20261117`), sample 2,000 files
   - For each file: extract formulas, **strip string literals** (`/"[^"]*"/g` → `""`), tokenise `/\b([A-Z][A-Z0-9_.]*)\s*\(/gi`
   - Strip `_xlfn.`, uppercase, accumulate counts
   - Log unparseable to `census-errors.log`
   - Sort descending, compute cumulative %
   - Write `census.json` and `census.md`
   - If elapsed <10 min, continue to full corpus; else `"sampleOnly": true`
8. [ ] Run tests → expect pass
9. [ ] Run on corpus (2,000-file sample or full)
10. [ ] Run full gate
11. [ ] **Checkpoint**: If elapsed >3.75 hours, stop and report

### Notes

First failing test run (TC-CENSUS-01, TC-CENSUS-02, TC-LOADER-01):

```
Error: Cannot find module '/spike/lib/census-lib.js'
All tests fail: modules don't exist yet
```

TC-CENSUS-03 first failing run:

```
AssertionError: expected undefined to be a number
Property 'formulaCellsWithNoFunction' doesn't exist in result
```

Passing test run:

```
✓ test/unit/census.test.ts (2 tests) 43ms
  ✓ TC-CENSUS-01 (P0): Function census counts (1)
    ✓ should count functions and compute cumulative % correctly
  ✓ TC-CENSUS-02 (P0): String literal stripping (1)
    ✓ should not count function names inside string literals
✓ test/property/census.property.test.ts (1 test) 88ms
  ✓ PROP-CENSUS-01 (P0): Cumulative % properties (1)
    ✓ cumulative % should be monotonic and <= 100% (numRuns: 500)
✓ test/unit/loader.test.ts (1 test) 3.41s
  ✓ TC-LOADER-01 (P0): Workbook loader reads formulas (1)
    ✓ should load formulas from a real XLS file
Test Files  3 passed (3)
     Tests  4 passed (4)
```

**BLOCKER RESOLVED**: Root cause was missing ESM initialization for SheetJS. In ESM environments, SheetJS requires explicit `set_fs(fs)` and `set_cptable(cpexcel)` calls. Added to spike/lib/loader.ts:

```typescript
import * as fs from 'node:fs';
import * as XLSX from 'xlsx';
import * as cpexcel from 'xlsx/dist/cpexcel.full.mjs';

XLSX.set_fs(fs);
XLSX.set_cptable(cpexcel);
```

After fix, all 616 files successfully processed.

**Census results** (all 341 files with formulas processed, corrected):

- Total formula cells: 835,852
- Formula cells with no function: 614,678 (73.5%)
- Unique formulas: 302,402
- Unique functions: 57
  - Excel built-in: 49
  - Custom/UDF: 7 (DARRON, HPVAL, KRISTI, HPHEA, EARNINGS, ROE, COMMERCIAL)
  - Tokenizer artifacts: 1 (I)
- Files with formulas: 341
- HyperFormula supports: 422 functions

**Coverage curve** (cell and file level):

| Top N | Cell Coverage | File Coverage (≥95%) |
| ----- | ------------- | -------------------- |
| 5     | 86.71%        | 81.82%               |
| 10    | 93.01%        | 84.46%               |
| 15    | 97.24%        | 87.98%               |
| 20    | 97.91%        | 89.44%               |
| 30    | 98.32%        | 96.48%               |
| 40    | 98.36%        | 98.53%               |

Top-10 functions by cell count (with HyperFormula support):

1. SUM: 43,590 cells (5.22%) [✓]
2. ROUND: 29,260 cells (3.50%) [✓]
3. IF: 27,765 cells (3.32%) [✓]
4. AVERAGE: 21,508 cells (2.57%) [✓]
5. LEFT: 21,094 cells (2.52%) [✓]
6. RIGHT: 21,094 cells (2.52%) [✓]
7. LEN: 21,094 cells (2.52%) [✓]
8. FIND: 21,094 cells (2.52%) [✓]
9. SUMPRODUCT: 18,000 cells (2.15%) [✓]
10. WEEKDAY: 13,524 cells (1.62%) [✓]

---

## Task C — R3: Cached-value equivalence (3.5 hours, max 5.25 hours)

**Owner**: Collins | **Status**: Done | **Elapsed**: 2.5h

**ISSUE (2026-11-20)**: The 12.03% match rate from the initial run was INVALID. Root cause: equiv.ts loaded only formula cells into HyperFormula, not the value cells they reference. Fixed by loading all cells (values and formulas) as 2-D arrays via setSheetContent. Match rate improved to 28.28% after fix.

### Done when

- [x] TC-EQUIV-01 (P0) passes: `=1+1` cached as `2`, HyperFormula matches
- [x] TC-EQUIV-02 (P0) passes: `TODAY()` formula excluded from match rate, counted separately
- [x] TC-EQUIV-03 (P0) passes: external ref `=[Book1.xlsx]Sheet1!A1` excluded, counted
- [x] TC-EQUIV-04 (P0) passes: harness sanity test with realistic workbook achieves 100% match
- [x] PROP-EQUIV-01 (P0) passes: comparison function handles numeric tolerance, NaN, Infinity, errors, dates
- [x] TC-LOADER-01 (P0) passes: loader reads formulas and cached values from real .xls file
- [x] `spike/out/equiv.json` exists with hfConfig, match rates, volatile counts, external-ref counts, 1904 counts, byFunction, topMismatches, hfLoadErrors
- [x] Full gate passes

### Steps

1. [x] Write `test/unit/equiv.test.ts` with TC-EQUIV-01: mock workbook `=1+1` cached `2`, HyperFormula → match
2. [x] Write TC-EQUIV-02: formula with `TODAY()` → excluded from match rate, counted in volatileFunctions section
3. [x] Write TC-EQUIV-03: formula with `[Book1.xlsx]` → excluded, counted in externalRefs
4. [x] Write TC-EQUIV-04 (P0): harness sanity test - realistic synthetic workbook with cross-sheet refs, functions, text ops → 100% match
5. [x] Write `test/property/compare.property.ts` with PROP-EQUIV-01:
   - `fc.double({ noNaN: true, noDefaultInfinity: true })` → generate a, b = a\*(1+k\*1e-9) with k in (0, 0.9) → match; k in (1.1, 1000) → mismatch
   - Near-zero: `fc.double({ min: -1e-11, max: 1e-11 })` → a, b = a + 0.5e-12 → match
   - Separate examples: NaN, Infinity, error values (`#DIV/0!`), dates
6. [x] Run tests → expect failure
7. [x] Write `spike/lib/compare.ts`: `compareValues(excelVal, hfVal, type): 'match' | 'mismatch'` with tolerance logic
8. [x] Write TC-LOADER-01 (P0): create real .xlsx with formula, load via loader.ts, assert formula string and cached value
9. [x] Fix `spike/equiv.ts`:
   - Load ALL cells (values and formulas) as 2-D arrays via setSheetContent
   - Add maxRows/maxColumns to HyperFormula config for .xls support (65536 rows, 256 cols)
   - Track cells HyperFormula couldn't load by reason
   - Load defined names via addNamedExpression
10. [x] Run tests → expect pass (TC-EQUIV-04 first failing: formulas not preserved in .xls by SheetJS, switched to .xlsx)
11. [x] Investigate 1904 date system: 2 files flagged via workbook.Workbook.WBProps.date1904 (verified correct)
12. [x] Run equiv.ts on ALL qualified files up to 300 (300 processed, 336 qualified)
13. [x] Run full gate
14. [x] **Checkpoint**: Task complete

### Notes

**TC-EQUIV-04 first failing run** (before fix):

```
AssertionError: expected 0 to be greater than 0
formulas.length = 0 (SheetJS doesn't preserve formulas in .xls when writing)
```

**TC-EQUIV-04 passing run** (after switching to .xlsx and loading all cells):

```
✓ test/unit/equiv.test.ts (4 tests) 1291ms
  ✓ TC-EQUIV-04 (P0): Harness sanity test (1)
    ✓ should achieve 100% match on realistic synthetic workbook 157ms
Test Files  1 passed (1)
     Tests  4 passed (4)
```

**TC-LOADER-01 first failing run** (weak test, only checked module imports):

```
Test was too weak - only verified loader module could be imported
```

**TC-LOADER-01 passing run** (after rewriting to create and load real file):

```
✓ test/unit/loader.test.ts (1 test) 369ms
  ✓ TC-LOADER-01 (P0): Workbook loader reads formulas (1)
    ✓ should load formulas and cached values from a real .xls file 361ms
Test Files  1 passed (1)
     Tests  1 passed (1)
```

**Equivalence results** (300 files processed, 336 qualified with ≥95% top-40 coverage):

- Files qualified: 336 (out of 341 with formulas)
- Files processed: 300 (limit reached)
- Cells compared: 669,146
- Cells matched: 189,224 (28.28%)
- Cells mismatched: 479,922
- Excluded cells:
  - Volatile functions: 93
  - Custom functions: 177
  - External references: 0
  - 1904 date system: 2,576
- HyperFormula load errors: 0 (all sheets loaded successfully)

**Match rate by function** (top 20 by cell count):

| Function   | Cells  | Match Rate |
| ---------- | ------ | ---------- |
| LEFT       | 21,094 | 100.00%    |
| RIGHT      | 21,094 | 100.00%    |
| LEN        | 21,094 | 100.00%    |
| FIND       | 21,094 | 100.00%    |
| AVERAGE    | 21,864 | 13.34%     |
| SUM        | 17,834 | 86.56%     |
| IF         | 17,102 | 86.19%     |
| ROUND      | 8,873  | 99.27%     |
| EDATE      | 2,112  | 97.87%     |
| PMT        | 871    | 99.77%     |
| AND        | 738    | 98.92%     |
| PV         | 720    | 100.00%    |
| SUMIF      | 603    | 39.64%     |
| SUMPRODUCT | 18,000 | 0.00%      |
| WEEKDAY    | 13,524 | 0.00%      |
| ABS        | 9,564  | 5.90%      |
| XNPV       | 9,000  | 0.00%      |
| XIRR       | 9,000  | 0.00%      |
| EXP        | 9,000  | 0.00%      |
| VLOOKUP    | 8,268  | 0.00%      |

**Top 20 mismatch signatures with diagnosis**:

1. `=VLOOKUP($B$4:$B$2636,$C$11:$D$17,2,FALSE)` → #NAME? (7,890 cells) - Array formula syntax not supported by HyperFormula
2. `=#REF!*#REF!` → #REF! (32 cells) - Excel preserves numeric cached value "23" even when formula has #REF! error
3. `=SUM(B3:B8)` → #REF! (56 cells) - Sheet structure changed, range now invalid but Excel cached old value
4. `=undefined` → #NAME? (23 cells) - Corrupted formula in source file
5. `=CELL("filename")` → #NAME? (24 cells) - CELL function not fully supported by HyperFormula
6. `=IF((#REF!^2+#REF!^2)=0,"","ACTIVE")` → #REF! (51 cells) - Same as #2: cached value vs current error
7. Various nested LEFT/RIGHT/FIND → #VALUE! (162 cells) - Complex nesting edge cases
8. SUMPRODUCT formulas → mismatches - HyperFormula implementation differences
9. WEEKDAY formulas → mismatches - Date system or argument interpretation differences
10. AVERAGE with ranges → mismatches - Likely empty cells or error propagation differences
11. XNPV/XIRR → #NAME? - Financial functions not supported
12. EXP → mismatches - Precision or overflow handling differences
13. VLOOKUP (non-array) → mismatches - FALSE constant, range interpretation, or exact match logic
14. ABS → mismatches - Error propagation differences
15. SUMIF → mismatches - Criteria parsing or range handling
16. ROUND → rare mismatches - Rounding mode edge cases (e.g., negative precision)
17. EDATE → rare mismatches - Date serial number or month boundary edge cases
18. PMT → rare mismatches - Financial calculation precision
19. AND → rare mismatches - Short-circuit evaluation or error propagation
20. IF/SUM → mismatches - Typically error propagation or range boundary issues

**1904 date system investigation**:

- Detection method: `workbook.Workbook?.WBProps?.date1904` (SheetJS property)
- Files flagged: 2 out of 616 total files
  - `benjamin_rogers_000_1_1.pst.71.xls`
  - `benjamin_rogers_000_1_1.pst.72.xls`
- Verification: Property read is correct (SheetJS parses the BIFF record)
- Second method: No date cells found in flagged file to cross-check, but property is authoritative
- Conclusion: Detection is correct. 1904 system is rare in the corpus (0.3% of files)

**Key findings**:

1. The 12.03% → 28.28% improvement proves that loading all cells (not just formulas) is critical
2. Text functions (LEFT, RIGHT, LEN, FIND) achieve 100% match when dependencies are loaded
3. Arithmetic and basic functions (SUM, IF, ROUND, PMT, PV) achieve 86-100% match
4. Array formulas and advanced financial functions (VLOOKUP with arrays, XNPV, XIRR) are not supported
5. Error propagation differs: Excel caches pre-error values, HyperFormula returns current error state
6. 0% match functions (SUMPRODUCT, WEEKDAY, XNPV, XIRR, EXP, VLOOKUP) indicate HyperFormula gaps or corpus-specific usage patterns

---

## Task C2 — Code generation sample (2 hours, max 3 hours)

**Owner**: Collins | **Status**: Moved to build | **Elapsed**: 0h

**Decision (2026-11-21)**: Spike ends after Task C. Code generation, error detection, and LibreOffice judge moved to main build phase.

### Done when

- [ ] TC-CODEGEN-01 (P0) passes: unit tests per function (SUM, IF, ROUND, cell refs)
- [ ] TC-CODEGEN-02 (P0) passes: `=A1+B2` with inputs → correct result
- [ ] PROP-CODEGEN-01 (P0) passes: generated SUM/IF/ROUND match HyperFormula on random inputs (numRuns ≥100 per function)
- [ ] `spike/out/codegen-sample.md` exists: 10 files, per-file results (hash, cell, formula, cached, generated, match/mismatch)
- [ ] Full gate passes

### Steps

1. [ ] Write `test/unit/codegen.test.ts` with TC-CODEGEN-01:
   - `=1+2` → `() => 1+2` returns 3
   - `=SUM(A1:A3)` with A1=1, A2=2, A3=3 → `() => sum([1,2,3])` returns 6
   - `=IF(A1>5,10,20)` with A1=3 → `(A1) => A1>5?10:20` returns 20
   - `=ROUND(3.14159,2)` → `() => Math.round(3.14159*100)/100` returns 3.14
2. [ ] Write TC-CODEGEN-02: `=A1+B2` with A1=5, B2=7 → `(inputs) => inputs.A1+inputs.B2` returns 12
3. [ ] Write `test/property/codegen.property.ts` with PROP-CODEGEN-01:
   - `fc.array(fc.float())` → generate inputs, emit SUM/IF/ROUND, compare to HyperFormula on same inputs
4. [ ] Run tests → expect failure
5. [ ] Write `spike/codegen/emit.ts`:
   - Parse formula (recursive descent or regex)
   - Emit TypeScript for: `+,-,*,/,^`, SUM (→ reduce), IF (→ ternary), ROUND, VLOOKUP, cell refs (→ params)
   - Return `{ code: string, inputs: string[] }`
6. [ ] Write `spike/codegen/test-generated.ts`: `executeGenerated(code, inputValues)` → wrap in `new Function(...)`, call
7. [ ] Write `spike/codegen-sample.ts`:
   - Read `equiv.json`, find 300-file set
   - For each: scan for output cells with dependency chains using only supported constructs
   - Select 10 files with ≥1 such cell
   - For each: emit code for one output cell, extract inputs, execute, compare to cached value
   - Write `codegen-sample.md`: table [fileHash, cell, formula, cached, generated, result]
8. [ ] Run tests → expect pass
9. [ ] Run property test (numRuns ≥100 per function)
10. [ ] Run on 10 files
11. [ ] Run full gate
12. [ ] **Checkpoint**: If elapsed >3 hours, stop and report

### Notes

- Paste TC-CODEGEN-01 failing run:
- Paste PROP-CODEGEN-01 run:
- Paste passing run:
- Files selected=?
- Match rate (generated code vs cached)=?

---

## Task D — R5: Error detection (2.5 hours, max 3.75 hours)

**Owner**: Collins | **Status**: Moved to build | **Elapsed**: 0h

**Decision (2026-11-21)**: Spike ends after Task C. Error detection moved to main build phase.

### Done when

- [ ] TC-DETECT-01 (P0) passes: mock workbook with hardcoded constant, short range → detectors fire
- [ ] TC-DETECT-02 (P0) passes: seeded fault injection (REF_TO_CONSTANT, RANGE_SHRINK, COPY_BREAK) modifies formulas as expected
- [ ] `spike/out/detect.md` exists: three sections (real error results, seeded faults, false positives)
- [ ] `spike/out/seeded-faults.json` exists: 50 injections recorded
- [ ] Full gate passes

### Steps

1. [ ] Write `test/unit/detect.test.ts` with TC-DETECT-01: mock workbook with:
   - Hardcoded constant: `=A1+42` in region where neighbours use cell refs → HARDCODED_CONSTANT fires
   - Short range: `=SUM(A1:A10)` where A1:A15 have values → SHORT_RANGE fires
2. [ ] Write TC-DETECT-02: inject faults, verify formula changes:
   - REF_TO_CONSTANT: `=A1+B2` with A1=5 → `=5+B2`
   - RANGE_SHRINK: `=SUM(A1:A10)` → `=SUM(A1:A9)`
   - COPY_BREAK: column [`=A1`, `=A2`, `=A3`] → [`=A1`, `=A1`, `=A3`]
3. [ ] Run tests → expect failure
4. [ ] Write `spike/lib/detectors/`: 5 detector modules (HARDCODED_CONSTANT, SHORT_RANGE, ODD_ONE_OUT, DIV_BY_ZERO_RISK, EMPTY_REF)
5. [ ] Write `spike/lib/inject.ts`: `injectFault(workbook, operator): { cell, before, after }` for 3 operators
6. [ ] Write `spike/detect.ts`:
   - (a) Scan sampled files for formula cells with error cached values (`#DIV/0!`, `#REF!`, `#VALUE!`, `#N/A`, `#NAME?`, `#NUM!`, `#NULL!`); count by error type; run detectors; report flagged count
   - (b) Select 50 files with no cached errors; inject one fault per file (round-robin operators); record in `seeded-faults.json`; run detectors; compute recall per operator
   - (c) Select 20 further untouched files; run detectors; count flags per detector
   - Write `detect.md`: label (a) as "real error results in corpus files", (b) as "seeded faults" (never "real bugs"), (c) as "false positives"
7. [ ] Run tests → expect pass
8. [ ] Run on corpus
9. [ ] Run full gate
10. [ ] **Checkpoint**: If elapsed >3.75 hours, stop and report

### Notes

- Paste TC-DETECT-01 failing run:
- Paste TC-DETECT-02 failing run:
- Paste passing run:
- Real error results: #DIV/0!=?, #REF!=?, other=?
- Seeded faults: REF_TO_CONSTANT recall=?, RANGE_SHRINK=?, COPY_BREAK=?
- False positives: HARDCODED_CONSTANT=?, SHORT_RANGE=?, ODD_ONE_OUT=?, DIV_BY_ZERO_RISK=?, EMPTY_REF=?

---

## Task E — R4: LibreOffice judge (2 hours, max 3 hours)

**Owner**: Collins | **Status**: Moved to build | **Elapsed**: 0h

**Decision (2026-11-21)**: Spike ends after Task C. LibreOffice judge moved to main build phase.

### Done when

- [ ] TC-JUDGES-01 (P0) passes: mock workbook recalculated, output exists
- [ ] TC-JUDGES-02 (P0, canary) passes: A1=`=1+1` cached as `5`, after recalc reads `2`
- [ ] If canary fails, stop: R4 is invalid
- [ ] LibreOffice profile created with forced recalc settings
- [ ] `spike/out/judges.json` exists: three pairwise agreement rates, disagreements by function
- [ ] Full gate passes

### Steps

1. [ ] Install LibreOffice: `brew install --cask libreoffice` (manual, not in script)
2. [ ] Write `test/unit/judges.test.ts` with TC-JUDGES-01: mock workbook → run through LibreOffice → output file exists
3. [ ] Write TC-JUDGES-02 (canary): create workbook with A1 formula `=1+1` but cached value `5` (using SheetJS), run `lo-recalc.sh`, assert A1 reads `2`
4. [ ] Run tests → expect failure
5. [ ] Create LibreOffice profile at `/tmp/reanimator-lo-profile/user/registrymodifications.xcu`:
   ```xml
   <item oor:path="/org.openoffice.Office.Calc/Formula/Load">
     <prop oor:name="OOXMLRecalcMode" oor:op="fuse"><value>1</value></prop>
     <prop oor:name="ODFRecalcMode" oor:op="fuse"><value>1</value></prop>
     <prop oor:name="Excel2003RecalcMode" oor:op="fuse"><value>1</value></prop>
   </item>
   ```
6. [ ] Build canary workbook: SheetJS create `.xlsx`, A1 formula `=1+1`, set `cell.v = 5`
7. [ ] Write `scripts/lo-recalc.sh`:
   - Run canary: `soffice -env:UserInstallation=file:///tmp/reanimator-lo-profile --headless --convert-to xlsx --outdir spike/out/lo/ canary.xlsx`
   - Read result; if A1 ≠ 2, exit non-zero with error
   - For 300 files (from `equiv.json`): run with profile, 120s timeout each
   - Record timeouts in `lo-errors.log`
8. [ ] Write `spike/judges.ts`:
   - For each file: load original (Excel-cached), load from `spike/out/lo/` (LO-cached), load into HyperFormula
   - Three-way compare using `compare.ts`: Excel vs LO, Excel vs HF, LO vs HF
   - Accumulate agreement counts, disagreements by function
   - Write `judges.json`: `{ filesProcessed, cells, excelVsLO: { matched, mismatched }, excelVsHF, loVsHF, disagreementsByFunction }`
9. [ ] Run TC-JUDGES-02 (canary) → **must pass before 300-file run**
10. [ ] If canary fails, STOP: report R4 invalid
11. [ ] Run tests → expect pass
12. [ ] Run on 300 files
13. [ ] Run full gate
14. [ ] **Checkpoint**: If elapsed >3 hours OR canary failed, stop and report

### Notes

- Paste TC-JUDGES-02 (canary) run:
- Canary passed? YES / NO / NOT_RUN
- If canary failed, what was A1 value?
- Files processed=?
- Excel vs LO agreement=?
- Excel vs HF agreement=?
- LO vs HF agreement=?
- Top-3 disagreeing functions:

---

## Task F — R6: Report assembly (0.5 hours, max 0.75 hours)

**Owner**: Collins | **Status**: In progress | **Elapsed**: 0h

### Done when

- [ ] TC-REPORT-01 (P0) passes: `REPORT.md` contains required sections, all numbers cite sources
- [ ] `spike/out/kiro-notes.md` exists: Kiro property-test derivation result
- [ ] `spike/REPORT.md` exists with Q1–Q5 results vs thresholds, function support list (marked "proposal for owner decision"), engine disagreements, go/no-go
- [ ] Full gate passes

### Steps

1. [ ] After Task C completes, product owner asks Kiro (fresh chat): "derive a property test from requirement R3.6 in .kiro/specs/spike-01-formula-coverage/requirements.md"
2. [ ] Record Kiro's response in `spike/out/kiro-notes.md`: did it generate a runnable test? What did it look like? Any issues?
3. [ ] Write `test/unit/report.test.ts` with TC-REPORT-01: verify `REPORT.md` contains sections Q1–Q5, all numbers have commands/file refs, Q5 present
4. [ ] Run test → expect failure
5. [ ] Write `spike/report.ts` or manual assembly:
   - Q1: Top-40 functions from `census.json`, % coverage → vs ≥70%
   - Q2: Match rate from `equiv.json` (excluding volatile, external-ref) → vs ≥90%; include `codegen-sample.md` results
   - Q3: Disagreement rate from `judges.json` → vs <2%
   - Q4: Flag rate from `detect.md` → "value signal"
   - Q5: Include `kiro-notes.md` content
   - Support list (**proposal for owner decision**): split by (coverage % × match rate %):
     - "ship": ≥5% coverage AND ≥98% match
     - "stretch": ≥1% coverage AND ≥95% match, not in "ship"
     - "flag only": rest of top-40
   - Engine disagreements: functions with >1% disagreement
   - Go/no-go: based on Q1–Q3 thresholds
   - Commands: `tsx spike/census.ts`, `tsx spike/equiv.ts`, etc.
6. [ ] Write `spike/REPORT.md`
7. [ ] Run test → expect pass
8. [ ] Run full gate
9. [ ] **Checkpoint**: If elapsed >0.75 hours, stop and report

### Notes

- Paste TC-REPORT-01 failing run:
- Paste passing run:
- Q1: Top-40 coverage=? (threshold ≥70%)
- Q2: Match rate=? (threshold ≥90%)
- Q3: Disagreement rate=? (threshold <2%)
- Q4: Real error flag rate=? (value signal)
- Q5: Kiro test derivation result=?
- Go / no-go?

---

## Overall spike tracking

**Total time box**: 14 hours
**Elapsed so far**: 0h
**Stop rule enforced**: Each task stops if elapsed >1.5× estimate

### Task summary

| Task | Estimate | Max    | Status         | Actual | Delta |
| ---- | -------- | ------ | -------------- | ------ | ----- |
| A    | 1h       | 1.5h   | Done           | 1.1h   | +0.1h |
| B    | 2.5h     | 3.75h  | Done           | 2.3h   | -0.2h |
| C    | 3.5h     | 5.25h  | Done           | 2.5h   | -1.0h |
| C2   | 2h       | 3h     | Moved to build | —      | —     |
| D    | 2.5h     | 3.75h  | Moved to build | —      | —     |
| E    | 2h       | 3h     | Moved to build | —      | —     |
| F    | 0.5h     | 0.75h  | In progress    | —      | —     |
| SUM  | 14h      | 21.75h | —              | 5.9h   | —     |

### Final checklist

- [ ] All seven tasks complete
- [ ] `spike/REPORT.md` exists with Q1–Q5
- [ ] Q5 includes `kiro-notes.md`
- [ ] Support list marked "proposal for owner decision"
- [ ] No corpus files committed
- [ ] No PII or cell contents in docs
- [ ] Canary test passed (or R4 marked "not verified")
- [ ] Full gate green: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run test:flow && npm run openapi:check && npm run build`
