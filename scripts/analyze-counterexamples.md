# Property Test Counterexamples Analysis

## 1. IFERROR: [null, 0]

**Test:** `=IFERROR(null, 0)`

**Expected behavior:**

- If value is null (blank), it's not an error, so return the value itself
- IFERROR(blank, 99) should return blank, not 99

**Issue:** Our implementation returns `null`, HyperFormula returns `0`

**Root cause:** This is the IFERROR-blank issue we already identified and documented as correct. The property test comparison is treating `null` (blank) vs `0` as different types.

**Fix needed:** The property test's `compareValues` function needs to handle the known difference that HyperFormula coerces blank to 0 in display, while we correctly preserve blank as null.

---

## 2. SUMIFS

**Counterexample:** `sum_range=[[841997]], criteria_range=[[{error:"#DIV/0!"},null],[-0],[0],[{error:"#VALUE!"},0,false]], criteria=true`

**Problem:** This counterexample is malformed - the shape doesn't match between sum_range (1x1) and criteria_range (appears to be 4 rows with varying columns).

**Root cause:** The property test generator is creating mismatched shapes, which should return #VALUE! before we even get to the logic.

**Fix needed:** Need to verify our implementation correctly returns #VALUE! for shape mismatches.

---

## 3. COUNTIFS

**Counterexample:** `criteria_range=[[{error:"#N/A"},0,0],[0],[null]], criteria=0`

**Problem:** Shape mismatch - row 1 has 3 columns, row 2 has 1, row 3 has 1.

**Root cause:** Same as SUMIFS - the property test generator creates invalid shapes.

**Fix needed:** Verify #VALUE! for shape mismatches.

---

## 4. AVERAGEIFS

**Status:** HyperFormula doesn't support AVERAGEIFS

**Fix:** Skip this property test or use a different oracle.

---

## 5. INDEX

**Counterexample:** `array=[[0,0,"12"],[0],[false,0,0],[0,0],[{error:"#VALUE!"}]], row=3, col=9`

**Expected:** #REF! (column 9 is out of range)

**HyperFormula:** #NUM!

**Status:** Known difference, documented in docs/evidence/known-differences.md

**Fix needed:** Property test should handle this known difference.

---

## 6. MATCH

**Counterexample:** `lookup_array=[0,1], lookup_value=false, match_type=0`

**Issue:** Excel treats `FALSE` as 0 in numeric context, so MATCH(FALSE, [0,1], 0) should find 0 at position 1.

**Root cause:** Our implementation doesn't coerce boolean false to 0 for comparison.

**Fix needed:** Add boolean-to-number coercion in MATCH (and likely XLOOKUP) comparison logic.

---

## 7. XLOOKUP

**Counterexample:** `lookup_array=[32819,"abc",0,"abc",6615," 7 ",{error:"#DIV/0!"},"abc"] (8 items), return_array=[0,"abc",3,"12"] (4 items), lookup_value={error:"#VALUE!"}`

**Expected:** #VALUE! (either from lookup_value error or from array length mismatch)

**Root cause:** Array length mismatch (8 vs 4) should return #VALUE! before checking lookup_value.

**Fix needed:** Verify our XLOOKUP returns #VALUE! for this case.

---

## Action Items

1. **IFERROR:** Add known difference to property test comparison (blank vs 0)
2. **SUMIFS/COUNTIFS:** These may already work correctly - the counterexamples are shape mismatches
3. **AVERAGEIFS:** Skip property test (HF doesn't support)
4. **INDEX:** Add known difference to property test comparison (#REF! vs #NUM!)
5. **MATCH:** Fix boolean-to-number coercion
6. **XLOOKUP:** Verify length mismatch handling (may already be correct)
