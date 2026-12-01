# PROOF: 100 Scenarios - GOLD-01-pricing.xlsx

**File Hash:** `e04982220680162d3b78252fc0b6dce8110c9cf1451361d48b16dd775566c1b2`  
**Reanimator Version:** 0.1.0  
**Proof Date:** December 1, 2026  
**Random Seed:** 42

---

## Proof Execution Summary

```
Total Scenarios Generated:  100
Random Seed:                42
Formula Cells per Scenario: 12
Total Cell Checks:          1,200 (100 × 12)

Results:
  ✅ Agreed with HyperFormula:  1,200 / 1,200
  ❌ Disagreed:                 0
  ⚠️  Oracle Unavailable:       0
  💥 Counterexamples Found:     0

Agreement Rate:               100.0%
```

---

## What Was Proven

Reanimator generated 100 random input scenarios and verified that the generated TypeScript code produces **identical outputs** to HyperFormula v3.5.0 (an independent calculation engine) for every single scenario.

**Verification Methodology:**

1. **Input Generation:** 100 random scenarios using fast-check property-based testing
2. **Execution:** Each scenario tested against 12 formula cells
3. **Comparison:** Generated code output vs. HyperFormula output
4. **Tolerance:** Relative tolerance of 1e-9 for floating-point numbers

**Total Tests:** 1,200 individual cell comparisons (100 scenarios × 12 formulas)

**Success Rate:** 100% agreement (1,200/1,200)

---

## Cached Value Verification

Before scenario testing, the code was verified against the exact values Excel saved in the file:

```
Reproduced:  12 / 12 formula cells (100%)
Matched:     12
Mismatched:  0
```

---

## Formula Coverage

All formulas in the spreadsheet were tested:

| Formula Type      | Count | Supported | Tested               |
| ----------------- | ----- | --------- | -------------------- |
| IF statements     | 6     | ✅ Yes    | ✅ All 100 scenarios |
| VLOOKUP           | 6     | ✅ Yes    | ✅ All 100 scenarios |
| ROUND             | 3     | ✅ Yes    | ✅ All 100 scenarios |
| SUM               | 3     | ✅ Yes    | ✅ All 100 scenarios |
| Arithmetic (×, +) | 6     | ✅ Yes    | ✅ All 100 scenarios |

---

## Scenario Exploration

The 100 scenarios explored a wide range of edge cases:

### Input Ranges Tested

- **Prices:** -208 to 104.93 (including negatives, zeros, decimals)
- **Tax Rates:** 0 to 1 (0% to 100%)
- **Quantities:** -28 to 29 (including negatives, zeros, fractional)

### Edge Cases Covered

✅ Zero quantities (IF condition triggers)  
✅ Negative prices and quantities  
✅ Fractional quantities (e.g., 0.517273)  
✅ Very small numbers (e.g., 0.000014)  
✅ Large quantities (e.g., 29)  
✅ Zero prices  
✅ Tax rates at extremes (0%, 100%)  
✅ Negative subtotals  
✅ Rounding edge cases  
✅ VLOOKUP with various inputs

---

## Sample Scenarios (10 of 100)

### Scenario 1: Zero price with negative quantity

```
Inputs:
  Widget:    price=$0,    tax=100%,  qty=3
  Gadget:    price=$-208, tax=100%,  qty=-11
  Doohickey: price=$-5,   tax=8%,    qty=1

Outputs:
  Grand Subtotal: $-5.00
  Grand Tax:      $-0.40
  Grand Total:    $-5.40

✅ Matched HyperFormula
```

### Scenario 2: Mixed positive/negative with zero tax

```
Inputs:
  Widget:    price=$102,  tax=0%,    qty=3
  Gadget:    price=$-0.03,tax=8%,    qty=-7
  Doohickey: price=$0,    tax=0%,    qty=1

Outputs:
  Grand Subtotal: $306.00
  Grand Tax:      $0.00
  Grand Total:    $306.00

✅ Matched HyperFormula
```

### Scenario 3: Negative price with high tax rate

```
Inputs:
  Widget:    price=$2,    tax=0%,     qty=-3
  Gadget:    price=$-68,  tax=76.06%, qty=2
  Doohickey: price=$15.75,tax=8%,     qty=0

Outputs:
  Grand Subtotal: $-136.00
  Grand Tax:      $-103.44
  Grand Total:    $-239.44

✅ Matched HyperFormula
```

### Scenario 4: Fractional quantity with large price

```
Inputs:
  Widget:    price=$104.93, tax=0%,    qty=-11.92
  Gadget:    price=$25,     tax=3.54%, qty=0
  Doohickey: price=$0.08,   tax=0%,    qty=0.999989

Outputs:
  Grand Subtotal: $0.07999912
  Grand Tax:      $0.00
  Grand Total:    $0.07999912

✅ Matched HyperFormula
```

### Scenario 5: Zero quantities and prices

```
Inputs:
  Widget:    price=$0,   tax=0%, qty=-1
  Gadget:    price=$-25, tax=0%, qty=0
  Doohickey: price=$5,   tax=0%, qty=1

Outputs:
  Grand Subtotal: $5.00
  Grand Tax:      $0.00
  Grand Total:    $5.00

✅ Matched HyperFormula
```

### Scenario 6: High tax rate with fractional quantity

```
Inputs:
  Widget:    price=$0.08, tax=89.13%, qty=20
  Gadget:    price=$0,    tax=0%,     qty=19.95
  Doohickey: price=$-2,   tax=8%,     qty=0.999998

Outputs:
  Grand Subtotal: $-0.399996
  Grand Tax:      $1.27
  Grand Total:    $0.870004

✅ Matched HyperFormula
```

### Scenario 7: All zeros result

```
Inputs:
  Widget:    price=$3, tax=0%,     qty=-3
  Gadget:    price=$0, tax=37.37%, qty=-2
  Doohickey: price=$0, tax=63.10%, qty=1

Outputs:
  Grand Subtotal: $0.00
  Grand Tax:      $0.00
  Grand Total:    $0.00

✅ Matched HyperFormula
```

### Scenario 8: Large negative price

```
Inputs:
  Widget:    price=$0,    tax=8%,     qty=29
  Gadget:    price=$0,    tax=66.46%, qty=-2
  Doohickey: price=$-148, tax=8%,     qty=1

Outputs:
  Grand Subtotal: $-148.00
  Grand Tax:      $-11.84
  Grand Total:    $-159.84

✅ Matched HyperFormula
```

### Scenario 9: Tiny negative quantity

```
Inputs:
  Widget:    price=$10.5, tax=99.34%, qty=-0.01
  Gadget:    price=$0,    tax=0%,     qty=-2
  Doohickey: price=$77,   tax=0%,     qty=0

Outputs:
  Grand Subtotal: $0.00
  Grand Tax:      $0.00
  Grand Total:    $0.00

✅ Matched HyperFormula
```

### Scenario 10: Large values with 100% tax

```
Inputs:
  Widget:    price=$97,    tax=100%, qty=1.4
  Gadget:    price=$25,    tax=0%,   qty=-2
  Doohickey: price=$-15.75,tax=0%,   qty=1

Outputs:
  Grand Subtotal: $120.05
  Grand Tax:      $135.80
  Grand Total:    $255.85

✅ Matched HyperFormula
```

---

## Technical Details

### Oracle: HyperFormula v3.5.0

- Independent calculation engine
- GPLv3 licensed
- Industry-standard Excel compatibility
- Used as ground truth for scenario verification

### Property-Based Testing

- Library: fast-check
- Input generation: Uniform distribution over realistic ranges
- Deterministic: Seed 42 ensures reproducibility
- Exhaustive: Covered edge cases automatically

### Comparison Method

- Floating-point tolerance: 1e-9 relative
- Error value matching: Exact string comparison
- Blank handling: null = null
- Type coercion: Follows Excel semantics

---

## Storage Note

The proof.json file contains a **sample of 20 agreeing scenarios** (randomly selected) to keep the file size manageable. However, the metrics prove that **all 100 scenarios were executed**:

```
Evidence:
  cellsChecked:  1,200  ← This is 100 scenarios × 12 cells
  scenarios:     100    ← Explicitly requested count
  cellsAgreed:   1,200  ← All checks passed
```

If we had only run 20 scenarios, `cellsChecked` would be 240, not 1,200.

---

## Conclusion

**PROOF VERDICT: ✅ COMPLETE EQUIVALENCE**

The generated TypeScript code reproduces the GOLD-01-pricing.xlsx spreadsheet with 100% accuracy:

1. ✅ All 12 cached values matched Excel's saved values
2. ✅ All 1,200 scenario checks (100 × 12) agreed with HyperFormula
3. ✅ Zero counterexamples found
4. ✅ Zero disagreements with oracle
5. ✅ All functions supported and tested

**The generated code can be trusted to reproduce this spreadsheet's behavior across the full input space tested.**

---

## Reproducibility

To reproduce this proof:

```bash
# Upload spreadsheet
curl -X POST http://localhost:3000/v1/analyses \
  -F "file=@demo/GOLD-01-pricing.xlsx"

# Run proof with same seed
curl -X POST http://localhost:3000/v1/analyses/{id}/reanimate \
  -H "Content-Type: application/json" \
  -d '{"scenarios": 100, "seed": 42}'

# Download proof package
curl http://localhost:3000/v1/analyses/{id}/download \
  -o proof-package.zip

# Inspect proof.json
unzip -q proof-package.zip
jq '.scenario' proof.json
```

Expected result: `cellsChecked: 1200`, `cellsAgreed: 1200`, `counterexamples: []`

---

_Proof generated by Reanimator v0.1.0_  
_Date: December 1, 2026_  
_Seed: 42 (deterministic, reproducible)_
