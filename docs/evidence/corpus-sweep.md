# Corpus sweep — real workbooks through the real HTTP stack

**Date:** 2026-12-03 · **Build:** commit `bce5e30` · **Script:** `scripts/corpus-sweep.ts` (seed 20261203)
**Corpus:** 1,232 files from the Enron spreadsheet corpus (`spike/data`, not committed). Counts only: no file names or contents appear here.

How it runs: `configureApp()` + Fastify `inject` (the same routes, workers, limits and response schemas as the live server; formula limit 20,000 instead of the demo server's 1,000).

- **Pass A:** every file → `POST /v1/analyses` (upload, analysis, review summary).
- **Pass B:** 150 seeded files with formulas → `POST /v1/analyses/{id}/reanimate` (code, cached-value check, 20 scenarios, explanation).

## Results (final build)

| Pass A: upload                                          | Files |
| ------------------------------------------------------- | ----- |
| Accepted (201)                                          | 656   |
| Text exports named `.xls` → `415 UNSUPPORTED_FILE_TYPE` | 282   |
| No formulas → `422 NO_FORMULAS`                         | 268   |
| Over 20,000 formula cells → `422 WORKBOOK_TOO_COMPLEX`  | 24    |
| Analysis timed out → `504 JOB_TIMEOUT`                  | 2     |

| Pass B: full conversion (150 files)                        | Count                                  |
| ---------------------------------------------------------- | -------------------------------------- |
| Converted (200)                                            | 150 of 150                             |
| Formula cells                                              | 145,944                                |
| Supported (converted)                                      | 142,914                                |
| Matched the values Excel saved                             | 141,243 (98.8%)                        |
| Did not match                                              | 1,673 (in 48 files)                    |
| Scenario checks                                            | 2,534,578                              |
| Agreed with HyperFormula                                   | 2,011,706                              |
| Not independently checkable (HyperFormula cannot evaluate) | 520,933                                |
| Disagreed                                                  | 1,939 (0.1% of checkable; in 24 files) |

## What the sweep found and fixed (before → after)

| Finding                                                                        | Before                  | After                           |
| ------------------------------------------------------------------------------ | ----------------------- | ------------------------------- |
| Conversions crashing (500)                                                     | 20 of 150 sampled files | 0                               |
| Text exports told "couldn't read this spreadsheet"                             | 282                     | 0 (given the file-type message) |
| "Settings" without a label (all inputs counted as settings)                    | 89,160 in 422 files     | 3,074 in 272 files              |
| Explanation lines labelled by a bare cell address                              | 344                     | 3                               |
| Raw ranges (`B5:M5`) in explanations                                           | 419                     | 0                               |
| Cells where HyperFormula agrees with Excel but not Reanimator (sweep-3 sample) | 259                     | 5                               |

Root causes fixed (each with a failing-first test): unsupported status not propagated transitively; sheet names compared case-sensitively; references to sheets missing from the file read as blank instead of reported as external links; formulas returning blank where Excel shows 0; numbers 40,000–50,000 treated as dates regardless of format; the worker mapping file-type errors to "unreadable"; `scenarios: 0` returning 500.

## Mismatches checked against the independent engine (sweep-3 sample, after fixes)

For each cell whose converted value differs from the value Excel saved, HyperFormula recomputed the workbook from its saved inputs:

| Classification                                                    | Cells     |
| ----------------------------------------------------------------- | --------- |
| HyperFormula agrees with Reanimator, not with Excel's saved value | 1,216     |
| HyperFormula agrees with Excel, not with Reanimator               | 5         |
| No independent verdict (mostly HyperFormula `#NAME?` / `#ERROR!`) | 1,701     |
| **Total**                                                         | **2,922** |

Example of the first class (traced by hand): a monthly sheet where Excel saved `Q38 = 0` and `T38 = 7` for `T38 = +S38/Q38*-1`; with the saved inputs, Excel itself would show `#DIV/0!`. The workbook was saved without recalculating. These cells are reported as not matching; they are not reclassified.

## The same workbooks as `.xlsx` (2026-12-04)

The 934 genuine Excel files were re-saved as `.xlsx` with the same library (SheetJS; formulas, saved values and number formats kept; 10 could not be re-saved; these are library-written, not Excel-written, files) and swept the same way (seed 20261203).

| Measure                                       | `.xls`              | `.xlsx`                             |
| --------------------------------------------- | ------------------- | ----------------------------------- |
| Accepted / no formulas / over limit           | 656 / 268 / 24      | 650 / 264 / 20                      |
| Crashes or timeouts                           | 2 analysis timeouts | 0                                   |
| Full conversions                              | 150 of 150          | 150 of 150                          |
| Converted cells matching Excel's saved values | 98.8%               | 99.0% (88,438 of 89,311)            |
| Scenario checks that disagreed                | 0.1%                | 0.2% (3,608 of 1,664,742 checkable) |

File by file, the 650 workbooks read identically in both formats: 551,688 formula cells and 63,562 not-converted cells, with the same reason counts. The lower share of convertible formulas in the `.xlsx` Pass B sample (80.7%) comes from the different random sample, not the format.

Most common reason a formula is not converted, across the corpus: `WEEKDAY` (27,048 cells), then cells depending on unsupported ones (21,202) and external links (4,372).

## Not verified

- `.xlsx` files written by Excel itself (the `.xlsx` sweep used library-written copies of the corpus).
- The 1,701 cells without an independent verdict.
- Remaining readability findings: 3,554 table columns without a header row (shown by column letter), 3,074 unlabelled settings, 5 explanation lines over 400 characters.
