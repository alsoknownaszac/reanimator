# Known differences from HyperFormula

This document records verified differences between Reanimator's implementation and HyperFormula, where Reanimator follows Microsoft Excel's documented behavior.

## INDEX out-of-range error code

**Function:** `INDEX`

**Scenario:** Row or column index points outside the array bounds.

**HyperFormula result:** `#NUM!`

**Reanimator result:** `#REF!`

**Excel result:** `#REF!` (verified)

**Source:** [Microsoft Support: INDEX function](https://support.microsoft.com/en-us/office/index-function-a5dcf0dd-996d-40a4-a822-b56b061328bd)

> "row_num and column_num must point to a cell within array; otherwise, INDEX returns a #REF! error."

**Verdict:** Reanimator is correct. HyperFormula's `#NUM!` is a bug.

---

## AVERAGEIFS support

**Function:** `AVERAGEIFS`

**HyperFormula support:** Not implemented (returns `#NAME?` for formula parse errors)

**Reanimator support:** Implemented

**Verdict:** Cannot use HyperFormula as oracle for `AVERAGEIFS` property tests. Corpus tests with cached Excel values remain valid.
