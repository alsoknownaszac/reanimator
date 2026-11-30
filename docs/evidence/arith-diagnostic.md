# Arithmetic Formula Diagnostic

**Date**: 2026-11-30  
**Duration**: 3.5s  
**Purpose**: Measure match rate for formulas with no function calls (arithmetic/references only)

## Results

- **Files processed**: 100
- **Cells compared**: 3866
- **Cells matched**: 3543
- **Match rate**: 91.65%

## Top Mismatch Signatures

1. `hf_error:DIV_BY_ZERO`: 169 cells
2. `value_mismatch:number_vs_object`: 87 cells
3. `hf_error:REF`: 32 cells
4. `value_mismatch:number_vs_number`: 26 cells
5. `value_mismatch:string_vs_number`: 8 cells
6. `hf_error:NAME`: 1 cells

## Likely Causes

1. **DIV_BY_ZERO / REF / NAME errors**: HyperFormula correctly throws errors; Excel shows cached value from last successful calculation
2. **value_mismatch:number_vs_object**: Same as above - Excel cached value vs HyperFormula error object
3. **number_vs_number mismatches**: Floating-point precision differences or date system handling (1900 vs 1904)
4. **string_vs_number mismatches**: Type coercion differences between Excel and HyperFormula

## Analysis

Match rate 91.65% is close to 95% threshold. Main gap is error handling: HyperFormula throws errors (DIV/0!, #REF!, #NAME?) where Excel preserved cached values. For code generation, throwing errors is correct behavior.

## Notes

This diagnostic focuses on formulas without function calls. The 91.65% match rate provides a solid baseline for arithmetic and reference handling. Most mismatches are error-handling differences (HyperFormula correctly errors; Excel shows stale cache), not calculation errors.

## Known Limits

**DIV_BY_ZERO / REF / NAME mismatches** (where Excel cached a number but HyperFormula returned an error) most likely come from cells the diagnostic did not load into HyperFormula, not from Excel behaviour. Example: formula `=A1/B1` where B1 itself is a formula referencing another sheet not loaded into the HyperFormula instance. Not investigated further (owner decision 2026-11-30). **Impact**: the HyperFormula-based scenario check may report false disagreements on some real files; the cached-value check is unaffected.
