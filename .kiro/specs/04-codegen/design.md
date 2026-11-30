# Step 04 Design — Code Generator + Runtime Helpers

**Author:** Kiro + Product Owner  
**Date:** 2026-11-27  
**Status:** Approved with changes 2026-11-30

## Overview

The code generator transforms a parsed workbook + dependency graph into a pure TypeScript module implementing the spreadsheet's computation. The module has no runtime dependencies and compiles under `tsc --strict`.

## Architecture

```
┌─────────────────┐
│  Workbook +     │
│  Graph +        │ ──> AST Compiler ──> TypeScript ──> │  model.ts   │
│  Analysis       │                     Emitter          │  (pure ESM) │
└─────────────────┘                                      └─────────────┘
                                                                 │
                                                                 v
                                                         ┌──────────────┐
                                                         │  tsc --strict│
                                                         │  (validate)  │
                                                         └──────────────┘
```

**Modules:**

- `src/domain/codegen/compiler.ts` — AST → runtime IR
- `src/domain/codegen/emitter.ts` — IR → TypeScript source
- `src/domain/codegen/runtime.ts` — Excel semantics helpers (templates)
- `src/domain/codegen/types.ts` — IR types

## Runtime value representation

All runtime values are represented as a **discriminated union**:

```typescript
type RuntimeValue =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'boolean'; value: boolean }
  | { type: 'blank' }
  | { type: 'error'; value: string }; // '#DIV/0!', '#REF!', etc.
```

**Why tagged union?**

- Explicit blank representation (not `null` or `undefined`)
- Error propagation through all operations
- Type-safe coercion rules
- Matches Excel's internal type system

**Blank semantics:**

- In arithmetic: blank = 0
- In string concatenation: blank = ""
- In comparisons: blank < any number, blank = ""
- Property test verifies this against HyperFormula

## Excel coercion rules (must match HyperFormula)

### Arithmetic operators (`+`, `-`, `*`, `/`, `^`)

| Left   | Right   | Result                             |
| ------ | ------- | ---------------------------------- |
| number | number  | number                             |
| number | blank   | number (blank→0)                   |
| number | boolean | number (TRUE→1, FALSE→0)           |
| number | string  | #VALUE! (unless string is numeric) |
| number | error   | error (propagate)                  |
| blank  | blank   | 0 (both→0)                         |
| error  | \*      | error (short-circuit)              |

### Comparison operators (`=`, `<>`, `<`, `>`, `<=`, `>=`)

Type precedence: error > number > string > boolean > blank

- Errors propagate
- Different types: compare by precedence
- Same type: natural comparison
- Blank = "" (string), blank < 0 (number)

### String concatenation (`&`)

All types coerce to string:

- number → string representation
- boolean → "TRUE" / "FALSE"
- blank → ""
- error → propagate

## Supported functions (18 total, from Step 03)

**Arithmetic & logic:**

- `SUM(range|value, ...)` — sum values, skip non-numbers
- `IF(condition, trueValue, falseValue)` — ternary
- `ROUND(value, digits)` — half away from zero
- `ABS(value)` — absolute value
- `MIN(range|value, ...)`, `MAX(range|value, ...)`
- `AVERAGE(range|value, ...)` — arithmetic mean

**Financial (new in Step 04):**

- `PMT(rate, nper, pv, [fv], [type])` — loan payment
  - `fv` default = 0, `type` default = 0 (end of period)
  - Formula: `pv * rate / (1 - (1 + rate)^-nper)` when type=0 and fv=0
- `PV(rate, nper, pmt, [fv], [type])` — present value
  - Inverse of PMT

**Date (new in Step 04):**

- `EDATE(start_date, months)` — add months to serial date
  - 1900 date system with leapYear1900 bug
  - Use `HyperFormula` date logic, don't reimplement

**Text (new in Step 04):**

- `FIND(find_text, within_text, [start_num])` — 1-based index
  - Case-sensitive, returns #VALUE! if not found
  - `start_num` default = 1

**Lookup & reference:**

- `VLOOKUP(value, range, col, [approx])`, `HLOOKUP(value, range, row, [approx])`
- `INDEX(range, row, [col])`
- `MATCH(value, range, [type])`

**Statistical:**

- `COUNTIF(range, criteria)` — count matching cells

**String:**

- `CONCATENATE(text1, ...)`, `LEFT(text, num)`, `RIGHT(text, num)`, `MID(text, start, len)`, `LEN(text)`

## Property tests per function

Each function SHALL have a property test with 1000 runs comparing emitted helper to HyperFormula:

```typescript
// Example: ROUND property test
fc.assert(
  fc.property(
    fc.double({ min: -1e6, max: 1e6, noNaN: true }),
    fc.integer({ min: -10, max: 10 }),
    (value, digits) => {
      const expected = hf.calculateFormula(`ROUND(${value}, ${digits})`, 0);
      const actual = runtime_ROUND(toValue(value), toValue(digits));
      return compareValues(actual, expected) === 'MATCH';
    },
  ),
  { numRuns: 1000 },
);
```

**Domain constraints per function:**

- `ROUND`: value ∈ [-1e6, 1e6], digits ∈ [-10, 10]
- `PMT`: rate ∈ [0, 0.5], nper ∈ [1, 360], pv ∈ [1000, 1e6]
- `PV`: rate ∈ [0, 0.5], nper ∈ [1, 360], pmt ∈ [-10000, -100]
- `EDATE`: start_date ∈ [1, 50000], months ∈ [-120, 120]
- `FIND`: non-empty strings, start_num ∈ [1, 100]
- Others: use spike census data to constrain (e.g., SUM values ∈ [-1e9, 1e9])

## Worked Example: GOLD-01-pricing full model.ts

**Input workbook:**

- Sheet `PriceList`: Unit prices and tax rate (3 items)
- Sheet `Invoice`: Quantities, formulas for subtotal/tax/total
- Defined name: `TaxRate` → `PriceList!$C$2`
- 12 formula cells, 9 inputs, 3 outputs

**Dependency graph (from Step 03 analysis):**

```
Inputs (9): PriceList!B2, B3, B4, C2, Invoice!B2, B3, B4
Outputs (3): Invoice!C6, D6, E6 (grand totals)
Formulas (12): Invoice C2:E4 (3×3 grid), C6:E6 (totals)
Topo order: C2, D2, E2, C3, D3, E3, C4, D4, E4, C6, D6, E6
```

**Generated model.ts:**

```typescript
/**
 * Generated by Reanimator v0.1.0
 * Source: GOLD-01-pricing.xlsx (SHA256: a3f8b2...)
 * Generated: 2026-11-27T18:30:00Z
 *
 * This file was generated from an Excel spreadsheet.
 * It contains no runtime dependencies and compiles with tsc --strict.
 */

// ============================================================================
// Runtime value representation
// ============================================================================

type RuntimeValue =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'boolean'; value: boolean }
  | { type: 'blank' }
  | { type: 'error'; value: string };

function isError(v: RuntimeValue): v is { type: 'error'; value: string } {
  return v.type === 'error';
}

function toNumber(v: RuntimeValue): number {
  if (v.type === 'number') return v.value;
  if (v.type === 'blank') return 0;
  if (v.type === 'boolean') return v.value ? 1 : 0;
  if (v.type === 'string') {
    const n = Number(v.value);
    if (!isNaN(n)) return n;
  }
  return NaN; // Will propagate as #VALUE! in operations
}

function toString(v: RuntimeValue): string {
  if (v.type === 'string') return v.value;
  if (v.type === 'blank') return '';
  if (v.type === 'boolean') return v.value ? 'TRUE' : 'FALSE';
  if (v.type === 'number') return String(v.value);
  return v.value; // error
}

// ============================================================================
// Arithmetic operators
// ============================================================================

function op_add(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  if (isError(left)) return left;
  if (isError(right)) return right;
  const l = toNumber(left);
  const r = toNumber(right);
  if (isNaN(l) || isNaN(r)) return { type: 'error', value: '#VALUE!' };
  return { type: 'number', value: l + r };
}

function op_multiply(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  if (isError(left)) return left;
  if (isError(right)) return right;
  const l = toNumber(left);
  const r = toNumber(right);
  if (isNaN(l) || isNaN(r)) return { type: 'error', value: '#VALUE!' };
  return { type: 'number', value: l * r };
}

function op_gt(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  if (isError(left)) return left;
  if (isError(right)) return right;
  // Type precedence: error > number > string > boolean > blank
  if (left.type !== right.type) {
    const precedence = { error: 4, number: 3, string: 2, boolean: 1, blank: 0 };
    return {
      type: 'boolean',
      value: precedence[left.type] > precedence[right.type],
    };
  }
  if (left.type === 'number' && right.type === 'number') {
    return { type: 'boolean', value: left.value > right.value };
  }
  if (left.type === 'string' && right.type === 'string') {
    return { type: 'boolean', value: left.value > right.value };
  }
  return { type: 'boolean', value: false };
}

// ============================================================================
// Functions
// ============================================================================

function fn_IF(
  condition: RuntimeValue,
  trueValue: RuntimeValue,
  falseValue: RuntimeValue,
): RuntimeValue {
  if (isError(condition)) return condition;
  const cond = condition.type === 'boolean' ? condition.value : toNumber(condition) !== 0;
  return cond ? trueValue : falseValue;
}

function fn_ROUND(value: RuntimeValue, digits: RuntimeValue): RuntimeValue {
  if (isError(value)) return value;
  if (isError(digits)) return digits;
  const v = toNumber(value);
  const d = Math.floor(toNumber(digits));
  if (isNaN(v) || isNaN(d)) return { type: 'error', value: '#VALUE!' };

  // Excel ROUND: half away from zero
  const multiplier = Math.pow(10, d);
  const sign = v >= 0 ? 1 : -1;
  const result = (Math.round(Math.abs(v) * multiplier) / multiplier) * sign;

  return { type: 'number', value: result };
}

function fn_SUM(...args: RuntimeValue[]): RuntimeValue {
  let sum = 0;
  for (const arg of args) {
    if (isError(arg)) return arg;
    if (arg.type === 'number') {
      sum += arg.value;
    }
    // Skip blanks, strings, booleans
  }
  return { type: 'number', value: sum };
}

// ============================================================================
// Input/Output interfaces
// ============================================================================

export interface Inputs {
  /** PriceList!B2 — Unit price for Widget */
  priceList_B2: number;
  /** PriceList!B3 — Unit price for Gadget */
  priceList_B3: number;
  /** PriceList!B4 — Unit price for Doohickey */
  priceList_B4: number;
  /** PriceList!C2 — Tax rate (defined name: TaxRate) */
  priceList_C2: number;
  /** PriceList!C3 — Tax rate row 2 */
  priceList_C3: number;
  /** PriceList!C4 — Tax rate row 3 */
  priceList_C4: number;
  /** Invoice!B2 — Quantity for Widget */
  invoice_B2: number;
  /** Invoice!B3 — Quantity for Gadget */
  invoice_B3: number;
  /** Invoice!B4 — Quantity for Doohickey */
  invoice_B4: number;
}

export interface Outputs {
  /** Invoice!C6 — Grand subtotal */
  invoice_C6: number;
  /** Invoice!D6 — Grand tax */
  invoice_D6: number;
  /** Invoice!E6 — Grand total */
  invoice_E6: number;
}

// ============================================================================
// Computation
// ============================================================================

export function compute(inputs: Inputs): Outputs {
  // Convert inputs to RuntimeValue
  const priceList_B2: RuntimeValue = { type: 'number', value: inputs.priceList_B2 };
  const priceList_B3: RuntimeValue = { type: 'number', value: inputs.priceList_B3 };
  const priceList_B4: RuntimeValue = { type: 'number', value: inputs.priceList_B4 };
  const priceList_C2: RuntimeValue = { type: 'number', value: inputs.priceList_C2 };
  const priceList_C3: RuntimeValue = { type: 'number', value: inputs.priceList_C3 };
  const priceList_C4: RuntimeValue = { type: 'number', value: inputs.priceList_C4 };
  const invoice_B2: RuntimeValue = { type: 'number', value: inputs.invoice_B2 };
  const invoice_B3: RuntimeValue = { type: 'number', value: inputs.invoice_B3 };
  const invoice_B4: RuntimeValue = { type: 'number', value: inputs.invoice_B4 };

  // Topological order: C2, D2, E2, C3, D3, E3, C4, D4, E4, C6, D6, E6

  // Invoice!C2: =IF(B2>0, PriceList!B2*B2, 0)
  const invoice_C2 = fn_IF(
    op_gt(invoice_B2, { type: 'number', value: 0 }),
    op_multiply(priceList_B2, invoice_B2),
    { type: 'number', value: 0 },
  );

  // Invoice!D2: =ROUND(C2*PriceList!C2, 2)
  const invoice_D2 = fn_ROUND(op_multiply(invoice_C2, priceList_C2), {
    type: 'number',
    value: 2,
  });

  // Invoice!E2: =C2+D2
  const invoice_E2 = op_add(invoice_C2, invoice_D2);

  // Invoice!C3: =IF(B3>0, PriceList!B3*B3, 0)
  const invoice_C3 = fn_IF(
    op_gt(invoice_B3, { type: 'number', value: 0 }),
    op_multiply(priceList_B3, invoice_B3),
    { type: 'number', value: 0 },
  );

  // Invoice!D3: =ROUND(C3*PriceList!C3, 2)
  const invoice_D3 = fn_ROUND(op_multiply(invoice_C3, priceList_C3), {
    type: 'number',
    value: 2,
  });

  // Invoice!E3: =C3+D3
  const invoice_E3 = op_add(invoice_C3, invoice_D3);

  // Invoice!C4: =IF(B4>0, PriceList!B4*B4, 0)
  const invoice_C4 = fn_IF(
    op_gt(invoice_B4, { type: 'number', value: 0 }),
    op_multiply(priceList_B4, invoice_B4),
    { type: 'number', value: 0 },
  );

  // Invoice!D4: =ROUND(C4*PriceList!C4, 2)
  const invoice_D4 = fn_ROUND(op_multiply(invoice_C4, priceList_C4), {
    type: 'number',
    value: 2,
  });

  // Invoice!E4: =C4+D4
  const invoice_E4 = op_add(invoice_C4, invoice_D4);

  // Invoice!C6: =SUM(C2:C4)
  const invoice_C6 = fn_SUM(invoice_C2, invoice_C3, invoice_C4);

  // Invoice!D6: =SUM(D2:D4)
  const invoice_D6 = fn_SUM(invoice_D2, invoice_D3, invoice_D4);

  // Invoice!E6: =SUM(E2:E4)
  const invoice_E6 = fn_SUM(invoice_E2, invoice_E3, invoice_E4);

  // Extract outputs (must be numbers, throw if error)
  if (invoice_C6.type === 'error')
    throw new Error(`Output invoice_C6 is error: ${invoice_C6.value}`);
  if (invoice_D6.type === 'error')
    throw new Error(`Output invoice_D6 is error: ${invoice_D6.value}`);
  if (invoice_E6.type === 'error')
    throw new Error(`Output invoice_E6 is error: ${invoice_E6.value}`);

  return {
    invoice_C6: toNumber(invoice_C6),
    invoice_D6: toNumber(invoice_D6),
    invoice_E6: toNumber(invoice_E6),
  };
}
```

**Expected behavior:**

```typescript
const result = compute({
  priceList_B2: 10.5,
  priceList_B3: 25.0,
  priceList_B4: 15.75,
  priceList_C2: 0.08,
  priceList_C3: 0.08,
  priceList_C4: 0.08,
  invoice_B2: 3,
  invoice_B3: 2,
  invoice_B4: 1,
});

// result = { invoice_C6: 97.25, invoice_D6: 7.78, invoice_E6: 105.03 }
```

## Implementation plan

### Phase 1: IR compiler (2h)

1. `src/domain/codegen/compiler.ts`:
   - Input: `Workbook`, `Graph`, `Analysis`
   - Output: `CodegenIR` (typed intermediate representation)
   - Walk topo order, compile each formula to IR statements
   - Identify inputs (non-formula cells referenced by formulas)
   - Identify outputs (heuristic: last row totals, or user-specified)

2. IR types (`types.ts`):
   ```typescript
   interface CodegenIR {
     inputs: Array<{ id: string; ref: string; label?: string; type: 'number' | 'string' }>;
     outputs: Array<{ id: string; ref: string; label?: string; type: 'number' | 'string' }>;
     statements: Array<IRStatement>;
     metadata: { source: string; hash: string; version: string; timestamp: string };
   }

   type IRStatement = {
     id: string; // calc_Sheet1_A1
     ref: string; // Sheet1!A1
     label?: string; // from adjacent cell
     expr: IRExpr;
   };

   type IRExpr =
     | { kind: 'input'; id: string }
     | { kind: 'literal'; value: RuntimeValue }
     | { kind: 'binary'; op: BinaryOp; left: IRExpr; right: IRExpr }
     | { kind: 'unary'; op: UnaryOp; operand: IRExpr }
     | { kind: 'call'; fn: string; args: IRExpr[] }
     | { kind: 'ref'; id: string }; // reference to another cell
   ```

### Phase 2: TypeScript emitter (2h)

1. `src/domain/codegen/emitter.ts`:
   - Input: `CodegenIR`
   - Output: TypeScript source string
   - Emit header comment
   - Emit runtime helpers (from templates in `runtime.ts`)
   - Emit `Inputs`, `Outputs` interfaces
   - Emit `compute()` function with topological statements
   - Format with Prettier (optional, but nice)

2. `src/domain/codegen/runtime.ts`:
   - Template strings for each helper function
   - `RuntimeValue` type definition
   - Operators: `op_add`, `op_subtract`, `op_multiply`, `op_divide`, `op_power`, `op_concat`, `op_eq`, `op_ne`, `op_lt`, `op_gt`, `op_le`, `op_ge`
   - Functions: `fn_<NAME>` for each of 18 supported functions
   - Use HyperFormula as oracle during development, then inline the logic

### Phase 3: Property tests per function (2h)

1. `test/property/codegen-functions.property.test.ts`:
   - One `describe` block per function
   - 1000 runs each
   - Compare emitted helper to HyperFormula result
   - Use `compareValues` from spike for tolerance

2. Example structure:
   ```typescript
   describe('PROP-CG-ROUND', () => {
     it('should match HyperFormula for 1000 random inputs', () => {
       fc.assert(
         fc.property(
           fc.double({ min: -1e6, max: 1e6, noNaN: true }),
           fc.integer({ min: -10, max: 10 }),
           (value, digits) => {
             const hf = HyperFormula.buildEmpty({ licenseKey: 'gpl-v3' });
             hf.addSheet('Sheet1');
             hf.setCellContents({ sheet: 0, col: 0, row: 0 }, [[value]]);
             hf.setCellContents({ sheet: 0, col: 1, row: 0 }, [[digits]]);
             const expected = hf.calculateFormula(`ROUND(A1, B1)`, 0);

             const actual = fn_ROUND({ type: 'number', value }, { type: 'number', value: digits });

             return compareValues(actual, expected) === 'MATCH';
           },
         ),
         { numRuns: 1000 },
       );
     });
   });
   ```

## Test cases

### Unit tests (TC-CG-01..N)

- TC-CG-01: `op_add` with numbers, blanks, errors
- TC-CG-02: `op_multiply` with type coercion
- TC-CG-03: `op_gt` with type precedence
- TC-CG-04: `fn_IF` with boolean and numeric conditions
- TC-CG-05: `fn_ROUND` with positive, negative, edge cases
- TC-CG-06: `fn_SUM` with range of values, blanks, errors
- TC-CG-07: `fn_PMT` with standard loan terms
- TC-CG-08: `fn_EDATE` with 1900 date serials
- TC-CG-09: `fn_FIND` case-sensitive, not found → #VALUE!
- TC-CG-10: Error propagation through nested calls

### Property tests (PROP-CG-<FN>)

18 property tests, one per function, 1000 runs each.

### Integration tests

- TC-CG-TSC: Generated GOLD-01 compiles with `tsc --strict`
- TC-CG-GOLD-01..05: Generate code for each GOLD fixture, verify structure
- PROP-CG-DET: Generate twice with same input, compare byte-for-byte

## Open questions for product owner

1. **Output inference heuristic:** Current plan is "last row with formulas" or user-specified in API. Should we also detect totals by formula pattern (e.g., SUM of column above)?

2. **Input type inference:** Plan is "all non-formula cells referenced by formulas are inputs, type = number by default". Should we infer string/boolean from cached value types?

3. **Label extraction:** Plan is "look left, then look up" for adjacent text labels. Should we limit to 1 cell away, or scan entire row/column?

4. **Error handling in generated code:** Current plan throws Error when output is error value. Should we return `{type:'error'}` and let caller handle?

5. **Function prioritization:** 18 functions is a lot. Should we implement core set (SUM, IF, ROUND, +/-/*, VLOOKUP) first and defer financial/date functions to verify architecture?

**Recommended answers:**

1. Use "last row totals" heuristic for hackathon scope; user-specified later
2. Infer from cached types (number, string, boolean); default to `any` if ambiguous
3. Limit to 1 cell left or 1 cell up only
4. Throw Error for hackathon scope (simpler); return error type later
5. Implement all 18 to prove architecture; use HyperFormula as oracle (copy its logic, don't reimplement from scratch)

## Risks & mitigations

| Risk                                     | Impact | Mitigation                                          |
| ---------------------------------------- | ------ | --------------------------------------------------- |
| Property tests fail (function mismatch)  | High   | Use HyperFormula source as reference, copy logic    |
| Generated code doesn't compile           | High   | Emit to temp file, run `tsc`, parse errors, iterate |
| Excel semantics too complex (edge cases) | Medium | Limit to observed corpus patterns, document gaps    |
| Performance (large workbooks)            | Medium | Defer optimization; prove correctness first         |
| Date 1900 bug compatibility              | Low    | HyperFormula handles this; copy its implementation  |

## Success criteria

1. ✅ Generate `model.ts` for GOLD-01
2. ✅ Compiles with `tsc --strict` with zero errors
3. ✅ All 18 function property tests pass (1000 runs each)
4. ✅ Determinism test passes (identical output on re-gen)
5. ✅ GOLD-01 cached-value test passes (Step 05 dependency)

## Next steps

1. Product owner reviews this design
2. If approved, create `tasks.md` and move to implementation
3. If changes needed, revise design and re-review
4. Do NOT start implementation until design is approved

---

## Review changes 2026-11-30

**Tech lead review approved with the following changes:**

### 1. Function set (18 total)

**Final set:** SUM, IF, ROUND, AVERAGE, SUMIF, COUNTIF, ABS, MIN, MAX, AND, PMT, PV, LEFT, RIGHT, LEN, FIND, VLOOKUP, EDATE

**Removed from original design:** HLOOKUP, INDEX, MATCH, CONCATENATE, MID

### 2. Header comment (no timestamp)

```typescript
// Generated by Reanimator v0.1.0 from <full sha256>. Do not edit; regenerate instead.
```

Determinism requirement: no timestamp, no varying metadata.

### 3. Comparison operators (corrected Excel semantics)

**Type precedence:** number < text < boolean (FALSE < TRUE)

**Text comparison:** Case-insensitive for `=` and `<>`

**Blank handling:** A blank operand takes the type of the other operand:

- blank vs number → 0 vs number
- blank vs text → "" vs text
- blank vs boolean → FALSE vs boolean

**Error propagation:** Errors propagate (left operand first)

### 4. Ranges are first-class in IR

```typescript
interface IRRange {
  kind: 'range';
  cells: IRExpr[][]; // 2-D array, row-major
  isDirect: boolean; // true = cell reference, false = literal
}
```

**Function-specific range semantics:**

**SUM, AVERAGE, MIN, MAX:**

- In ranges and cell references: only numbers count (skip text, booleans, blanks)
- Typed-in literal arguments: coerced (TRUE=1, numeric text converted, non-numeric text → #VALUE!)
- Any error inside a range propagates
- AVERAGE with no numbers → #DIV/0!
- MIN/MAX with no numbers → 0

**SUMIF(range, criteria, [sum_range]) and COUNTIF(range, criteria):**

- Criteria supports: numbers, text, operators (=, <>, <, >, <=, >=) prefixed to number/text
- Wildcards: `*` (any chars), `?` (one char), `~` (escape)
- Text matching: case-insensitive
- sum_range defaults to range, aligned by offset

**VLOOKUP(value, table, col, [approx=TRUE]):**

- Exact match (FALSE/0): case-insensitive, wildcards for text, #N/A if not found
- Approximate match (TRUE/omitted): last row where first-column value ≤ lookup value (sorted), #N/A if smaller than first
- col < 1 → #VALUE!, col > table width → #REF!

**AND:**

- Ranges skip text/blanks
- No logical values at all → #VALUE!

### 5. Errors are values, never thrown

**Output type:** `number | string | boolean | null | ExcelError`

```typescript
type ExcelError = {
  error: '#DIV/0!' | '#N/A' | '#NAME?' | '#NULL!' | '#NUM!' | '#REF!' | '#VALUE!';
};
```

**compute() never throws** — returns errors as values in the output.

### 6. Input type inference

- Type inferred from each input's cached value (number, string, boolean)
- Blank is passed as `null`
- Outputs come from Step 03 Analysis (no new heuristic needed)

### 7. Number precision (Excel's 15-significant-digit behaviour)

**ROUND implementation:**

```
sign × round-half-away-from-zero of Number((|v| × 10^d).toPrecision(15)) / 10^d
```

digits truncated toward zero

**Number → text** (for `&`, LEN, LEFT, RIGHT, FIND):

- Up to 15 significant digits
- No exponent for |v| in [1e-9, 1e15)
- No trailing zeros

**Text → number:**

- Trimmed, decimal or scientific notation only
- Empty or whitespace → #VALUE!
- Reject: hex/0x, "Infinity", etc.

### 8. Financial functions (corrected formulas)

**PMT(rate, nper, pv, [fv=0], [type=0]):**

```
if rate = 0:
  −(pv+fv)/nper
else:
  −(rate×(pv×(1+rate)^nper + fv)) / ((1+rate×type)×((1+rate)^nper − 1))
```

**PV:** Matching Excel formula including rate = 0 case

**Cash-flow sign convention:** Results are negative for positive pv (Excel's convention)

### 9. EDATE (inline implementation)

- 1900 date system with Excel's fake 29 Feb 1900 (serial 60)
- Clamp to end of month (31 Jan + 1 month = 28/29 Feb)
- Truncate months toward zero
- Negative result → #NUM!
- **Do not use HyperFormula at runtime** (GPLv3 licensing)

### 10. Text functions (corrected specs)

**LEFT/RIGHT:**

- num_chars default = 1
- negative → #VALUE!

**FIND:**

- Case-sensitive, no wildcards
- start_num default = 1
- Out of range or not found → #VALUE!

### 11. Licensing constraint

**Critical:** Implement every helper from Excel's documented behaviour. **Do not copy HyperFormula source** into runtime.ts or generated output (it is GPLv3 and would license customers' generated code). HyperFormula is used **only as the test oracle**.

### 12. Identifier rules (refined)

Format: `<sheet>_<address>` where:

- Sheet name: lowercased, non-[A-Za-z0-9] → `_`, prefix `s_` if starts with digit
- On collision: append `_2`, `_3` deterministically
- Never a TypeScript reserved word

**Labels:** Text cell immediately left, else immediately above, JSDoc only

### 13. Defined names

Resolve to their target cells or ranges at compile time (IR phase).

### 14. Property test requirements

- **One HyperFormula instance per describe block**, cell contents reset per run (not new instance per run)
- Generators must include: numbers (0, negatives, large/small), numeric text, non-numeric text, booleans, blanks, errors, and 2-D ranges for range functions
- numRuns = 1000 per function, seed printed
- **Documented exceptions:** A property that fails on an Excel behaviour HyperFormula gets wrong may be marked with a documented exception, listed in the Report

### 15. Implementation order (commit after each group)

**(a)** Operators + SUM, IF, ROUND, ABS, MIN, MAX, AVERAGE, AND  
**(b)** LEFT, RIGHT, LEN, FIND  
**(c)** SUMIF, COUNTIF, VLOOKUP  
**(d)** PMT, PV, EDATE

Commit messages: "Step 04a: ...", "Step 04b: ...", "Step 04c: ...", "Step 04d: ..."

### 16. Integration tests (corrected)

- **TC-CG-TSC:** Compile generated code for all 5 GOLD fixtures with `tsc --strict` via TypeScript compiler API in-process
- **TC-CG-GOLD-01..05:** Execute generated `compute()` with each fixture's own input values, assert every output equals cached value via `compareValues` (preview of Step 05)
- **PROP-CG-DET:** Generating twice gives byte-identical output

### Answers to design's open questions

1. **Output inference:** Use Step 03 outputs (no new heuristic)
2. **Input type inference:** Yes, infer from cached types
3. **Label extraction:** One cell left or one up only
4. **Error handling:** Return errors, never throw
5. **Function prioritization:** All 18, in order specified in item 15

### Implementation directives

- Do NOT stop for another review — implement fully
- Stop conditions: requirement ambiguous/conflicting with docs/plan.md; over 8 h total; property test fails after one focused repair and is not a documented HyperFormula exception
- Do NOT push
- Report format per tech.md: concise, per-group tests, property test results, TC-CG-GOLD results, hours used, owner actions needed
