# Spike 01 — Formula coverage and Excel equivalence: Design

Status: v2 · 2026-11-19 · Time box: 1.5 days · Owner: Collins

This design implements the requirements in `requirements.md` following the structure in `docs/spike-plan.md`, with adjusted timings and task ordering to prioritize non-LibreOffice work.

---

## Verified corpus sources

**Enron spreadsheet corpus** (Hermans & Murphy-Hill, 2015):

- Source: `https://github.com/SheetJS/enron_xls`
- Verified: 2026-11-19 via web_fetch
- Access method: GitHub repository contains `parse.mjs` NodeJS script that downloads spreadsheets from the Internet Archive
- Archives available: `edrm/` (original EDRM dataset, 74 GB full archive) and `nuix/` (cleaned version with PII removed, de-duplicated by MD5)
- Format: Contains `.xls` (BIFF2, binary Excel) and other formats saved as `.xls` (TSV, CSV, SYLK, HTML), as well as `.xlsx` where available
- Content: ~15,000 spreadsheets extracted from Enron Corporation emails made public after bankruptcy
- Verification method: Fetched repository README via web_fetch, confirmed repository active and scripts present

**Decision (original)**: Use the **Nuix archive** (`nuix/`) as primary source (PII removed, de-duplicated). Download only spreadsheet members, never the full archive. Hard cap total download at 5 GB; stop when ≥3,000 files containing formulas are on disk. Classify each file by its actual content (SheetJS `bookType` / magic bytes), not extension; count TSV/CSV/HTML/SYLK as "non-spreadsheet" and exclude them from all statistics. The `scripts/fetch-corpus.sh` will record which archive was used, and `spike/out/corpus-manifest.json` will record counts by real type (XLSX, XLS, XLSB, non-spreadsheet, etc.), computed at runtime as ISO date.

**Updated decision (2026-11-20, owner)**: The Nuix archive contains only 617 files total (339 with formulas). The spike proceeds on **all 339 available Nuix files**. The ≥3,000-file target and 2,000-file sample size are replaced by **"all available files"**. The full Hermans & Murphy-Hill corpus (figshare, ~15,000 files) will be fetched later by a GitHub Actions job, not locally. In Task C, select all files meeting the ≥95% top-40 coverage rule, up to 300, and report how many qualified.

---

## Time allocation (1.5 days = 14 hours)

Tasks ordered to complete non-LibreOffice work (R1, R2, R3, R5) first, with R4 (LibreOffice) last:

1. **R1 — Corpus fetch** (1 hour): download script, manifest recording with content-based classification
2. **R2 — Function census** (2.5 hours): parse all files, count functions, seeded 2,000-file sample, strip string literals before tokenizing
3. **R3 — Cached-value equivalence** (3.5 hours): HyperFormula comparison on 300 files with Excel-compatible config, volatile functions excluded
4. **C2 — Code generation sample** (2 hours): minimal TypeScript emitter for 10 files, verify generated code matches cached values
5. **R5 — Error detection** (2.5 hours): implement 5 detectors, measure against real errors and seeded faults
6. **R4 — LibreOffice judge** (2 hours): install, force recalculation with canary test, three-way comparison
7. **R6 — Report assembly** (0.5 hours): compile `spike/REPORT.md` with Q5 from Kiro flow check

Total: 14 hours. If any task exceeds 1.5× its estimate, stop and report rather than continuing.

---

## Architecture

All code lives in `spike/` (throwaway research) and `scripts/` (corpus utilities). Nothing under `src/`.

### File structure

```
spike/
  census.ts         R2 — function census
  equiv.ts          R3 — cached-value equivalence
  detect.ts         R5 — error detection
  judges.ts         R4 — LibreOffice comparison
  codegen/
    emit.ts         C2 — minimal TypeScript emitter
    test-generated.ts  C2 — execute generated code
  lib/
    loader.ts       SheetJS file loading utilities
    compare.ts      Value comparison with tolerance 1e-9
    sample.ts       Seeded random sampling utilities
    inject.ts       Fault injection for R5.2(b)
    classify.ts     Content-based file type classification
  data/             (git-ignored) downloaded corpus files
  out/              output JSON and markdown reports
    kiro-notes.md   Q5 — Kiro property test derivation result
scripts/
  fetch-corpus.sh   R1 — download from archive.org Nuix archive
  lo-recalc.sh      R4 — LibreOffice headless recalculation
  lo-profile/       R4 — dedicated LibreOffice profile with forced recalc
```

### Dependencies (already installed)

- `xlsx` (SheetJS 0.20.3 from CDN): read `.xls` and `.xlsx` with `cellFormula: true`, `cellNF: true` (number format), cached values
- `hyperformula` (GPLv3): recalculation engine, `licenseKey: 'gpl-v3'`
- `tsx`: run TypeScript scripts directly
- `vitest`: test runner (tests first for each task)

### Sampling strategy (R2)

The census (R2) will process **all available files with formulas** from the corpus (339 files from Nuix archive, per owner decision 2026-11-20). No sampling is required since the corpus size is manageable. The full set will be processed with a deterministic ordering (alphabetically by file path) for reproducibility.

For compatibility with the original design that expected sampling, `spike/out/census.json` will record `"sampleSize": null` (indicating full corpus) and `"sampleOnly": false`.

### Content classification (R1)

Each downloaded file is classified by its actual content using SheetJS `read()` which returns `wb.bookType`:

- **Spreadsheets**: `xlsx`, `xlsb`, `xls`, `xlsm`, `biff8`, `biff5`, `biff4`, `biff3`, `biff2`
- **Non-spreadsheets** (excluded from all counts): `csv`, `txt`, `html`, `sylk`, `dif`, `prn`

The manifest records counts by detected type, not by file extension. Non-spreadsheet files are never opened for formula parsing.

### HyperFormula configuration (R3)

HyperFormula is configured for Excel compatibility:

```typescript
const hfConfig = {
  licenseKey: 'gpl-v3',
  leapYear1900: true, // Excel's 1900 leap year bug
  nullDate: { year: 1899, month: 12, day: 30 }, // Excel epoch
  functionArgSeparator: ',', // Excel uses comma
  localeLang: 'en-US',
  caseSensitive: false, // Excel is case-insensitive
  precisionRounding: 14, // Excel rounding precision
  useColumnIndex: false, // Excel uses A1 notation
};
```

This full config object is recorded in `equiv.json`. **1904 date system**: Workbooks using the 1904 date system (Mac Excel) are detected via `wb.Workbook.WBProps.date1904` and either handled by adjusting the epoch or excluded with a count recorded separately. Workbook defined names are loaded into HyperFormula as named expressions via `addNamedExpression()`. Formulas containing external workbook references (detected by `[` in formula string) are excluded and counted separately in `equiv.json`.

### Volatile functions (R3)

Cells whose formula directly uses `TODAY`, `NOW`, `RAND`, `RANDBETWEEN`, `INDIRECT`, `OFFSET`, `CELL`, or `INFO` are excluded from match-rate calculations and reported in their own section with counts by function. Volatile function detection: regex `/\b(TODAY|NOW|RAND|RANDBETWEEN|INDIRECT|OFFSET|CELL|INFO)\s*\(/i` on formula string.

### Comparison tolerance (R3.3)

Numbers compared with **relative tolerance 1e-9** (0.0000001%), absolute tolerance 1e-12 for values near zero:

```typescript
function numbersMatch(a: number, b: number): boolean {
  const maxAbs = Math.max(Math.abs(a), Math.abs(b));
  if (maxAbs < 1e-12) return Math.abs(a - b) <= 1e-12; // near zero
  return Math.abs(a - b) <= 1e-9 * maxAbs; // relative
}
```

Dates are compared as Excel serial numbers (numeric). Errors compared by type (`#DIV/0!`, `#REF!`, etc.). Strings and booleans exact match.

### Error detection (R5.1)

Five detectors implemented in `spike/lib/detectors/`:

1. **HARDCODED_CONSTANT**: Numeric literal inside a formula in a region (≥3 adjacent cells in same column or row) where neighbouring formulas reference cells
2. **SHORT_RANGE**: A range (e.g., `SUM(A1:A10)`) whose end is inside a contiguous data block (A1:A15 all have values)
3. **ODD_ONE_OUT**: A formula whose R1C1 representation differs from ≥3 neighbours in the same column
4. **DIV_BY_ZERO_RISK**: Division where denominator references a cell that is empty or zero in cached values
5. **EMPTY_REF**: Reference to an empty cell inside an arithmetic formula (`+`, `-`, `*`, `/`, `^`)

Each detector returns `{ cell: address, rule: string, detail: string }[]`.

### Ground truth evaluation (R5.2)

**(a) Real error results**: Scan all sampled files for formula cells whose cached Excel value is an error value (`#DIV/0!`, `#REF!`, `#VALUE!`, `#N/A`, `#NAME?`, `#NUM!`, `#NULL!`). Count by error type; report how many cells any detector flagged. Label in report as **"real error results in corpus files"**.

**(b) Seeded faults**: Select 50 files with no cached error values; inject one fault per file:

- `REF_TO_CONSTANT`: Replace one cell reference in a formula with its cached value (e.g., `=A1+B2` → `=42+B2` if A1 was 42)
- `RANGE_SHRINK`: Shorten one range by one row (e.g., `SUM(A1:A10)` → `SUM(A1:A9)`)
- `COPY_BREAK`: In a copied column of formulas, replace one with its neighbour shifted by one row (e.g., in column with `=A1`, `=A2`, `=A3`, change middle to `=A1`)

Record each injection in `spike/out/seeded-faults.json`: `{ fileHash, cell, operator, before, after }`. Run all detectors on the 50 modified files; report recall per operator. Label in report as **"seeded faults"**; do NOT describe as real bugs.

**(c) False positives**: Run all detectors on 20 further untouched files (not in the 50 seeded set); report flag counts per detector.

### LibreOffice setup (R4)

Install locally: `brew install --cask libreoffice` (macOS). Command: `soffice` or `/Applications/LibreOffice.app/Contents/MacOS/soffice`.

**Forced recalculation**: LibreOffice must be configured to always recalculate formulas on load. Use a dedicated profile:

```bash
soffice -env:UserInstallation=file:///tmp/reanimator-lo-profile \
  --headless --convert-to xlsx --outdir spike/out/lo/ <file>
```

The profile's `registrymodifications.xcu` sets:

```xml
<item oor:path="/org.openoffice.Office.Calc/Formula/Load">
  <prop oor:name="OOXMLRecalcMode" oor:op="fuse"><value>1</value></prop>
  <prop oor:name="ODF" RecalcMode" oor:op="fuse"><value>1</value></prop>
  <prop oor:name="Excel2003RecalcMode" oor:op="fuse"><value>1</value></prop>
</item>
```

(1 = "always recalculate", 0 = "never", 2 = "prompt")

**Canary test (TC-JUDGES-02, P0)**: Before processing 300 files, run a canary `.xlsx` where cell A1 has formula `=1+1` but a deliberately wrong cached value of `5` (built with SheetJS by setting `cell.v = 5, cell.f = '1+1'`). After `lo-recalc.sh`, A1 must read `2`. If the canary reads anything other than `2`, LibreOffice is not recalculating: stop and report. R4 is invalid if the canary fails.

Timeout per file: 120 seconds.

Three-way comparison: Excel-cached vs HyperFormula vs LibreOffice for each formula cell in the 300 selected files (same set as R3).

---

## Task breakdown

### Task A — R1: Corpus fetch (1 hour)

**Acceptance criteria**:

- AC-R1.1: `scripts/fetch-corpus.sh` downloads corpus to `spike/data/`, skips existing files, hard cap 5 GB, stops at ≥3,000 files with formulas
- AC-R1.2: Exit non-zero if URL unreachable, no fallback
- AC-R1.3: `git status` shows no corpus files
- AC-R1.4: `spike/out/corpus-manifest.json` records source URL, retrieval date (ISO, computed at runtime), file counts by actual content type (XLSX, XLS, XLSB, non-spreadsheet)

**Test**: TC-CORPUS-01 (P0) — Run `scripts/fetch-corpus.sh`, verify manifest written with ISO date, file counts by real type >0, `spike/data/` is git-ignored. TC-CORPUS-02 (P0) — Mock file classified by SheetJS `bookType`, TSV counted as non-spreadsheet.

**Implementation**:

1. Write tests (failing)
2. Write `spike/lib/classify.ts`: `classifyFile(path): 'XLSX' | 'XLS' | 'XLSB' | 'non-spreadsheet'` using SheetJS `read()` to get `bookType`
3. Write `scripts/fetch-corpus.sh`:
   - Download from Nuix archive (`https://github.com/SheetJS/enron_xls` → nuix/ tree)
   - Download only spreadsheet members, track total bytes
   - Stop when ≥3,000 files with formulas OR ≥5 GB downloaded
   - For each file, classify by content; count by real type
   - Write `spike/out/corpus-manifest.json`: `{ source: "https://github.com/SheetJS/enron_xls", archive: "nuix", retrievalDate: new Date().toISOString(), downloadSizeBytes: N, files: { XLSX: X, XLS: Y, XLSB: Z, nonSpreadsheet: W }, filesWithFormulas: F }`
4. Confirm `.gitignore` includes `spike/data/`
5. Run tests (pass), run script

**Estimated time**: 1 hour. **Stop condition**: If elapsed > 1.5 hours, stop and report.

---

### Task B — R2: Function census (2.5 hours)

**Acceptance criteria**:

- AC-R2.1: Reads all available spreadsheet files (XLSX, XLS, XLSB) with formulas from the corpus (339 files); counts cells and files per function
- AC-R2.2: Unparseable formulas counted as `UNPARSEABLE`, logged to `spike/out/census-errors.log`
- AC-R2.3: Writes `spike/out/census.json` and `census.md` with totals and function table, sorted descending by cell count, with cumulative %
- AC-R2.4: Function names case-insensitive, `_xlfn.` prefix stripped
- AC-R2.5: String literals stripped from formulas before extracting function names (so text like `"ABC("` is not counted)

**Test**: TC-CENSUS-01 (P0) — Mock workbook with 3 functions (SUM, IF, VLOOKUP), verify counts and cumulative %. TC-CENSUS-02 (P0) — Formula `=IF(A1="SUM(",1,2)` tokenizes as `IF` only, not `SUM`. PROP-CENSUS-01 (P0) — Property: cumulative % of top-N functions is monotonically increasing and ≤100%.

**Implementation**:

1. Write tests (failing)
2. Write `spike/lib/loader.ts`: `loadWorkbook(path): Workbook` using SheetJS `read(file, { cellFormula: true, cellNF: true })`
3. Write `spike/lib/sample.ts`: `sampleFiles(dir, seed, count): string[]` — enumerate, classify by content, filter real spreadsheets with formulas, shuffle with seed, take `count`
4. Write `spike/census.ts`:
   - Load `CENSUS_SEED` env var (default `20261117`), sample 2,000 files
   - For each file, extract formula strings (`cell.f`)
   - Strip string literals: regex replace `/"[^"]*"/g` with `""` before tokenizing
   - Tokenise with regex `/\b([A-Z][A-Z0-9_.]*)\s*\(/gi` (captures function names before `(`)
   - Strip `_xlfn.`, normalise to uppercase
   - Accumulate: `Map<function, { cells: number, files: Set<filePath> }>`
   - Log unparseable to `spike/out/census-errors.log`
   - Sort by cells descending, compute cumulative %
   - Write `census.json`: `{ seed, sampleSize, totalFiles, filesWithFormulas, totalFormulaCells, uniqueFormulas, functions: [{ name, cells, cellsPct, files, cumulativePct }] }`
   - Write `census.md`: markdown table
   - If elapsed < 10 minutes, repeat for remaining corpus files; else set `"sampleOnly": true`
5. Run tests (pass), run on corpus

**Estimated time**: 2.5 hours. **Stop condition**: If elapsed > 3.75 hours, stop and report.

---

### Task C — R3: Cached-value equivalence (3.5 hours)

**Acceptance criteria**:

- AC-R3.1: Selects 300 files with most formula cells, ≥95% functions in top-40 from R2
- AC-R3.2: Compares Excel cached vs HyperFormula recalculated for every non-volatile formula cell; HyperFormula configured for Excel compatibility (config recorded in equiv.json)
- AC-R3.3: Numbers: relative tolerance 1e-9, absolute 1e-12 near zero; strings/booleans exact; errors by type; dates as serials
- AC-R3.4: Writes `spike/out/equiv.json`: per-file and overall match rates, mismatches grouped by function, top-20 mismatch signatures, HyperFormula config, volatile function counts, 1904-date workbook handling, external-ref exclusions
- AC-R3.5: HyperFormula errors logged to `spike/out/equiv-errors.log`, continue processing
- AC-R3.6: (property) Comparison function correctly classifies numeric pairs inside/outside tolerance, handles NaN/Infinity, error values, dates

**Test**: TC-EQUIV-01 (P0) — Mock workbook with `=1+1` cached as `2`, HyperFormula recalculates, expect match. TC-EQUIV-02 (P0) — Formula with `TODAY()` excluded from match rate, counted separately. TC-EQUIV-03 (P0) — Formula with external ref `=[Book1.xlsx]Sheet1!A1` excluded, counted separately. PROP-EQUIV-01 (P0) — Property test for comparison function (R3.6) with comprehensive numeric, NaN, Infinity, error, date cases.

**Implementation**:

1. Write tests (failing)
2. Write `spike/lib/compare.ts`: `compareValues(excelVal, hfVal, type): 'match' | 'mismatch'` with tolerance logic
3. Write property test for `compareValues` using `fast-check`:

   ```typescript
   fc.assert(
     fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }), (a) => {
       // k in (0, 0.9) → match
       const k = fc.sample(fc.double({ min: 0, max: 0.9 }), 1)[0];
       const b = a * (1 + k * 1e-9);
       expect(compareValues(a, b, 'number')).toBe('match');

       // k in (1.1, 1000) → mismatch
       const k2 = fc.sample(fc.double({ min: 1.1, max: 1000 }), 1)[0];
       const c = a * (1 + k2 * 1e-9);
       expect(compareValues(a, c, 'number')).toBe('mismatch');
     }),
     { numRuns: 500 },
   );

   // Near-zero absolute branch
   fc.assert(
     fc.property(fc.double({ min: -1e-11, max: 1e-11 }), (a) => {
       const b = a + 0.5e-12;
       expect(compareValues(a, b, 'number')).toBe('match');
     }),
     { numRuns: 500 },
   );

   // Separate examples for NaN, Infinity, errors, dates
   ```

4. Write `spike/equiv.ts`:
   - Read `census.json`, extract top-40 functions by cell count
   - Enumerate all corpus files, count formula cells per file, filter to those ≥95% covered by top-40
   - Sort by formula cell count descending, take top 300
   - For each file:
     - Load with SheetJS (cached values)
     - Detect 1904 date system (`wb.Workbook.WBProps.date1904`); if present, adjust HyperFormula `nullDate` or exclude (record count)
     - Load into HyperFormula with Excel-compatible config (leapYear1900, nullDate, etc.)
     - Load workbook defined names as named expressions via `hf.addNamedExpression()`
     - For each formula cell:
       - Detect volatile functions (TODAY, NOW, RAND, RANDBETWEEN, INDIRECT, OFFSET, CELL, INFO); exclude from match rate, count separately
       - Detect external refs (`[` in formula); exclude from match rate, count separately
       - Compare cached vs HyperFormula output with `compare.ts`
     - Accumulate: cells compared, matched, mismatched by function, mismatch signatures `{ function, excelType, hfType, count }`, volatile counts, external-ref counts
   - Catch HyperFormula errors, log to `equiv-errors.log`
   - Write `equiv.json`: `{ hfConfig: {...}, filesProcessed, totalCells, matched, mismatched, matchRate, volatileFunctions: { TODAY: N, NOW: M, ... }, externalRefs: K, date1904Workbooks: J, byFunction: [{ name, cells, matched, mismatched }], topMismatches: [{ function, excelType, hfType, count }] }`
5. Run tests (pass), run on corpus

**Estimated time**: 3.5 hours. **Stop condition**: If elapsed > 5.25 hours, stop and report.

---

### Task C2 — Code generation sample (2 hours)

**Acceptance criteria**:

- AC-C2.1: Minimal TypeScript emitter `spike/codegen/emit.ts` handles arithmetic operators (`+`, `-`, `*`, `/`, `^`), SUM, IF, ROUND, VLOOKUP, cell references
- AC-C2.2: Selects 10 files from the 300 (R3 set) where ≥1 output cell's dependency chain uses only supported constructs
- AC-C2.3: For each file, emits TypeScript function for one output cell, executes with file's actual input values, compares result to Excel cached value using `compare.ts`
- AC-C2.4: Writes `spike/out/codegen-sample.md`: per-file results (file hash, cell, formula, cached value, generated value, match/mismatch)

**Test**: TC-CODEGEN-01 (P0) — Unit tests per function: `=1+2` → `() => 1+2`, `=SUM(A1:A3)` with A1=1,A2=2,A3=3 → `() => sum([1,2,3])`, `=IF(A1>5,10,20)` with A1=3 → `(A1) => A1>5?10:20` returns 20. TC-CODEGEN-02 (P0) — Cell reference `=A1+B2` with A1=5, B2=7 → `(inputs) => inputs.A1+inputs.B2` returns 12. PROP-CODEGEN-01 (P0) — For random numeric inputs, emitted SUM/IF/ROUND agree with HyperFormula on same inputs (fast-check, numRuns ≥ 100 per function).

**Implementation**:

1. Write tests (failing)
2. Write `spike/codegen/emit.ts`:
   - Parse formula string (simple recursive descent or regex-based)
   - Emit TypeScript AST nodes for: binary ops, SUM (→ `array.reduce((a,b)=>a+b,0)`), IF (→ ternary), ROUND (→ `Math.round`), VLOOKUP (→ array scan), cell refs (→ function parameter)
   - Return: `{ code: string, inputs: string[] }` where `inputs` are cell addresses referenced
3. Write `spike/codegen/test-generated.ts`: `executeGenerated(code, inputValues): number | string | boolean` — wraps code in `new Function(...)`, calls with input values
4. Write `spike/codegen-sample.ts`:
   - Read `equiv.json`, find 300-file set
   - For each file: scan for output cells (formulas not referenced by other formulas) whose dependency chains use only {+,-,\*,/,^,SUM,IF,ROUND,VLOOKUP,cell refs}
   - Select 10 files with ≥1 such cell
   - For each: emit code for one output cell, extract input values from workbook, execute, compare to cached value
   - Write `codegen-sample.md`: table with columns [file hash, cell, formula, cached, generated, result]
5. Run tests (pass), run property test, run on corpus

**Estimated time**: 2 hours. **Stop condition**: If elapsed > 3 hours, stop and report.

---

### Task D — R5: Error detection (2.5 hours)

**Acceptance criteria**:

- AC-R5.1: Five detectors implemented (HARDCODED_CONSTANT, SHORT_RANGE, ODD_ONE_OUT, DIV_BY_ZERO_RISK, EMPTY_REF)
- AC-R5.2: Measures against (a) real error results in corpus, (b) 50 seeded faults, (c) 20-file false-positive sample; writes `spike/out/detect.md`

**Test**: TC-DETECT-01 (P0) — Mock workbook with known patterns (hardcoded constant, short range), verify detectors fire. TC-DETECT-02 (P0) — Seeded fault injection: verify `REF_TO_CONSTANT`, `RANGE_SHRINK`, `COPY_BREAK` modify formula as expected.

**Implementation**:

1. Write tests (failing)
2. Write `spike/lib/detectors/`:
   - `hardcoded-constant.ts`: scan formula AST (or regex) for numeric literals, check neighbours reference cells
   - `short-range.ts`: parse range (`A1:A10`), check if data continues past end
   - `odd-one-out.ts`: convert formulas to R1C1, compare within column
   - `div-by-zero-risk.ts`: parse formula for `/`, check denominator cell cached value
   - `empty-ref.ts`: parse formula for cell refs in arithmetic context, check cached value is empty
3. Write `spike/lib/inject.ts`: `injectFault(workbook, operator): { cell, before, after }` for three operators
4. Write `spike/detect.ts`:
   - (a) Scan sampled files for formula cells with error cached values; count by error type; run detectors; report flagged count
   - (b) Select 50 files with no cached errors; inject one fault per file (round-robin operators); record in `seeded-faults.json`; run detectors; compute recall per operator
   - (c) Select 20 further untouched files; run detectors; count flags per detector
   - Write `spike/out/detect.md`: three sections labeled "real error results in corpus files", "seeded faults" (never "real bugs"), and "false positives"
5. Run tests (pass), run on corpus

**Estimated time**: 2.5 hours. **Stop condition**: If elapsed > 3.75 hours, stop and report.

---

### Task E — R4: LibreOffice judge (2 hours)

**Acceptance criteria**:

- AC-R4.1: `scripts/lo-recalc.sh` recalculates 300 files (same set as R3) with LibreOffice headless using dedicated profile with forced recalc, 120-second timeout per file, saves to `spike/out/lo/`
- AC-R4.2: Canary test (TC-JUDGES-02, P0) passes before processing 300 files: A1 with `=1+1` cached as `5` reads `2` after recalc
- AC-R4.3: `spike/judges.ts` compares Excel-cached vs LibreOffice vs HyperFormula for each formula cell; writes `spike/out/judges.json` with three pairwise agreement rates and disagreements by function

**Test**: TC-JUDGES-01 (P0) — Mock workbook recalculated with LibreOffice, verify output file exists. TC-JUDGES-02 (P0, canary) — Workbook with A1=`=1+1` cached as `5`, after lo-recalc, A1 reads `2`. If canary fails, stop: R4 invalid.

**Implementation**:

1. Write tests (failing)
2. Install LibreOffice: `brew install --cask libreoffice` (manual step, not in script)
3. Create LibreOffice profile with forced recalc:
   - Create `/tmp/reanimator-lo-profile/user/registrymodifications.xcu` with `OOXMLRecalcMode=1`, `ODFRecalcMode=1`, `Excel2003RecalcMode=1`
4. Build canary workbook: use SheetJS to create `.xlsx` with A1 formula `=1+1`, set `cell.v = 5` (wrong cached value)
5. Write `scripts/lo-recalc.sh`:
   - Run canary through `soffice -env:UserInstallation=file:///tmp/reanimator-lo-profile --headless --convert-to xlsx --outdir spike/out/lo/ canary.xlsx`
   - Read result; if A1 ≠ 2, exit non-zero with error message
   - For each of 300 selected files (read list from `equiv.json` or pass as args): run with profile, 120-second timeout
   - Record timeouts in `spike/out/lo-errors.log`
6. Write `spike/judges.ts`:
   - For each file in 300 set: load original (Excel-cached), load from `spike/out/lo/` (LO-cached), load into HyperFormula
   - For each formula cell: three-way compare (Excel vs LO, Excel vs HF, LO vs HF) using `compare.ts`
   - Accumulate: cells, agreement counts, disagreements by function
   - Write `judges.json`: `{ filesProcessed, cells, excelVsLO: { matched, mismatched }, excelVsHF: { ... }, loVsHF: { ... }, disagreementsByFunction: [{ name, excelVsLO, excelVsHF, loVsHF }] }`
7. Run tests (pass); **canary must pass before 300-file run**; run on corpus

**Estimated time**: 2 hours (includes LibreOffice install time). **Stop condition**: If canary fails, stop and report R4 invalid. If elapsed > 3 hours, stop and report.

---

### Task F — R6: Report assembly (0.5 hours)

**Acceptance criteria**:

- AC-R6.1: `spike/REPORT.md` contains Q1–Q5 results vs thresholds, function support list (proposed from coverage AND match rate), engine disagreements, go/no-go recommendation; every number marked **measured** or **not verified**
- AC-R6.2: No corpus cell contents, names, figures or file names beyond function names and counts; seeded-fault files never committed or shown
- AC-R6.3: Q5 result from Kiro property-test derivation recorded in `spike/out/kiro-notes.md` and included in report

**Test**: TC-REPORT-01 (P0) — Verify `REPORT.md` contains required sections, all numbers have commands or file references, Q5 present.

**Implementation**:

1. Write test (failing)
2. After Task C completes, product owner will ask Kiro (in a fresh chat) to "derive a property test from requirement R3.6 in .kiro/specs/spike-01-formula-coverage/requirements.md". Record Kiro's response in `spike/out/kiro-notes.md`; note whether it generated a runnable property test, what it looked like, any issues.
3. Write `spike/report.ts` or manual assembly:
   - Q1: Top-40 functions from `census.json`, % coverage → compare to ≥70% threshold
   - Q2: Match rate from `equiv.json` (excluding volatile functions, external refs) → compare to ≥90% threshold on supported functions; also include codegen-sample.md results
   - Q3: Disagreement rate from `judges.json` → compare to <2% threshold
   - Q4: Flag rate from `detect.md` on real errors → report as "value signal" (no gate)
   - Q5: Include content from `kiro-notes.md`
   - Support list: **Proposed for owner decision**, split functions by (coverage % × match rate %):
     - "ship" (≥5% coverage AND ≥98% match)
     - "stretch" (≥1% coverage AND ≥95% match, not in "ship")
     - "flag only" (everything else in top-40)
     - Mark as "proposal for owner decision"
   - Engine disagreements: List functions with >1% disagreement from `judges.json`
   - Recommendation: go/no-go based on Q1–Q3 thresholds
   - Append commands that produced each number: `tsx spike/census.ts`, `tsx spike/equiv.ts`, etc.
4. Write `spike/REPORT.md`
5. Run test (pass)

**Estimated time**: 0.5 hours. **Stop condition**: If elapsed > 0.75 hours, stop and report.

---

## Definition of done

Each task is done when:

1. Test exists and is named with its ID (TC-* or PROP-*)
2. Test's first run failed for the right reason (output pasted into task notes in `tasks.md`)
3. Implementation exists and test passes
4. Output files (JSON, markdown, logs) are written and contain expected structure
5. Full gate passes: `npm run format:check && npm run lint && npm run typecheck && npm test`
6. Task execution time does not exceed 1.5× its estimate (stop and report if it does)

The spike is done when:

- All seven tasks (A, B, C, C2, D, E, F) are complete
- `spike/REPORT.md` exists and answers Q1–Q5 with **measured** numbers
- Q5 includes Kiro property-test derivation result from `spike/out/kiro-notes.md`
- Go/no-go recommendation is stated with supporting evidence
- Function support list is marked "proposal for owner decision" with coverage AND match-rate criteria
- No corpus files committed, no PII or cell contents in docs
- Canary test passed for LibreOffice (if canary failed, R4 marked "not verified")

---

## Risks and mitigations

| Risk                                               | Impact | Mitigation                                                                                   |
| -------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------- |
| Corpus download fails (URL dead, archive changed)  | High   | Stop immediately, report to owner; recorded URL provides evidence for troubleshooting        |
| 2,000-file sample takes >10 minutes                | Medium | Sample-only mode accepted; record `"sampleOnly": true` in `census.json`                      |
| HyperFormula cannot load majority of files         | High   | Stop condition per spike plan; log errors, report files affected vs total                    |
| LibreOffice will not install or recalculate        | High   | Stop condition; report OS/version, error logs; R4 marked "not verified" in REPORT.md         |
| Match rate (Q2) below 90% threshold                | Medium | Report failure; analyze top mismatches; recommend either narrowing support list or no-go     |
| Disagreement rate (Q3) above 2%                    | Medium | Report failure; list disagreeing functions; recommend labeling strategy or no-go             |
| Seeded fault injection changes file interpretation | Low    | Validate injected formulas parse correctly; roll back injection if SheetJS/HyperFormula fail |

---

## Open questions (none — amendments resolved ambiguities)

All requirements are now clear after the two product-owner amendments:

1. File formats: `.xls` and `.xlsx` both supported, manifest records counts
2. Error evaluation: Real error results + seeded faults + false positives, no external error collection needed

---

## Dependencies on external systems

- **archive.org EDRM dataset**: Corpus download; if unavailable, spike cannot proceed (stop condition)
- **LibreOffice**: Independent judge for R4; if installation fails, R4 marked "not verified" (stop condition)

---

## Evidence trail

Every claim in `spike/REPORT.md` will cite:

- Command run: `tsx spike/census.ts` → `spike/out/census.json`
- File path: `spike/out/equiv.json` line 42
- Test result: `npm test -- TC-CENSUS-01` output pasted

No number will appear without its source.
