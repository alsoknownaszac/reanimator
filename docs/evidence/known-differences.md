# Known differences from HyperFormula

This document records verified differences between Reanimator's implementation and HyperFormula, where Reanimator follows Microsoft Excel's documented behavior.

## INDEX out-of-range error code

**Function:** `INDEX`

**Scenario:** Row or column index points outside the array bounds.

**HyperFormula result:** `#NUM!`

**Reanimator result:** `#REF!`

**Excel result:** `#REF!` (verified per Microsoft documentation)

**Source:** [Microsoft Support: INDEX function](https://support.microsoft.com/en-us/office/index-function-a5dcf0dd-996d-40a4-a822-b56b061328bd)

> "row_num and column_num must point to a cell within array; otherwise, INDEX returns a #REF! error."

**Verdict:** Reanimator is correct. HyperFormula's `#NUM!` does not match Excel or Microsoft documentation.

---

## AVERAGEIFS support

**Function:** `AVERAGEIFS`

**HyperFormula support:** Not implemented (returns `#NAME?` for formula parse errors)

**Reanimator support:** Implemented per Excel specification

**Verdict:** Cannot use HyperFormula as oracle for `AVERAGEIFS` property tests. Corpus tests with cached Excel values remain valid.

---

## Boolean-number type coercion in MATCH/XLOOKUP

**Functions:** `MATCH`, `XLOOKUP`

**Scenario:** Looking up a boolean value (TRUE/FALSE) in a numeric array, or vice versa.

**HyperFormula behavior:** Strict type matching - `MATCH(FALSE(), {0,1}, 0)` returns `#N/A` (not found)

**Reanimator behavior:** Strict type matching - `MATCH(false, [0,1], 0)` returns `#N/A` (not found)

**Citation needed:** Microsoft documentation does not explicitly state whether FALSE coerces to 0 in MATCH context. The MATCH function documentation ([link](https://support.microsoft.com/en-us/office/match-function-e8dffd45-c762-47d6-bf89-533f4a37673a)) states lookup_value can be "number, text, or logical value" but does not specify cross-type matching behavior.

**Verdict:** Following HyperFormula's stricter typing in absence of explicit Excel documentation proving otherwise. Property test generators produce booleans; these scenarios return #N/A as "not found" in both implementations.
