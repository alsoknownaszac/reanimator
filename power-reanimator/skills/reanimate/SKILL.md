---
name: reanimate
description: Convert Excel spreadsheet formulas into TypeScript code with proof of equivalence
---

# Reanimate Spreadsheet

Convert a business-critical Excel spreadsheet into owned, documented TypeScript API code, and prove the generated code reproduces the spreadsheet.

## When to activate

Use this skill when the user mentions:

- Converting spreadsheets to code
- Excel formulas to TypeScript
- Spreadsheet automation
- Formula extraction
- Verifying spreadsheet calculations
- Keywords: spreadsheet, excel, xlsx, xls, reanimate, formulas to code

**Important:** When using Reanimator's tools, show the tool's results to the user in full, using the wording rules; do not summarize them away or replace them with a build Report.

## Workflow

### Step 1: Analyze the spreadsheet

Call `reanimate_analyze` with the path to the `.xlsx` or `.xls` file (relative to workspace root).

Review the analysis with the user:

- Sheets found
- Number of formula cells
- **Inputs**: cells that formulas read from (show ID, cell address, label if available, current value)
- **Outputs**: formula cells not referenced by other formulas (show ID, cell address, formula)
- Unsupported constructs (cell address and reason)
- Functions used

Confirm with the user that the detected inputs and outputs match their expectations before proceeding.

### Step 2: Prove equivalence

Call `reanimate_prove` with the path and optionally:

- `scenarios`: number of test scenarios (default 200, max 500)
- `seed`: random seed for reproducible results

Review the proof results with the user, using **exact wording**:

- "Reproduced X of Y formula cells against the values Excel saved in your file"
- If scenarios ran: "Generated code is consistent with [engine] across N of M cell evaluations in P generated scenarios"
- If errors found: "Flagged N likely error(s) in the original spreadsheet: [rule names]"

**Never say:**

- "100% identical to Excel"
- "Proves your spreadsheet is correct"
- "Found a bug" (use "flagged a likely error")

Report the summary from the proof result, which follows these wording rules.

### Step 3: Explain health findings (if any)

If `health.findings` is not empty, explain each finding:

- Rule that fired
- Cell(s) affected
- What the rule detected and why it might be an error

Recommend reviewing those cells in Excel.

### Step 4: Generate code (on request)

When the user is ready to generate the package, ask them to name an output directory (must be inside the workspace).

Call `reanimate_generate` with:

- `path`: the spreadsheet path
- `outDir`: the directory name (will be created if it doesn't exist)

Report the files generated:

- `model.ts`: the TypeScript functions
- `model.test.ts`: Vitest tests encoding the proof scenarios
- `proof.json`: detailed proof results
- `health.json`: health findings
- `README.md`: how to use the generated package
- `package.json`: dependencies and test script
- `server.ts`: simple compute wrapper

### Step 5: Suggest next steps

After generation, suggest:

1. Review the generated `model.ts`
2. Run `npm install` in the output directory
3. Run `npm test` to verify the generated tests pass
4. Import the functions in their application

## Error handling

- If a path is outside the workspace, the tool will refuse it. Confirm the user meant a path relative to the workspace root.
- If a file is too large (>10 MB), report the limit and suggest splitting the spreadsheet.
- If the spreadsheet has no formulas, explain that Reanimator converts formulas, not static data.
- If many formulas are unsupported, list the unsupported functions and explain the current scope (see tool descriptions for supported function list).

## Limitations

- Maximum file size: 10 MB
- Supported functions: Common Excel functions (ABS, AND, AVERAGE, AVERAGEIF, AVERAGEIFS, CEILING, CHOOSE, CONCAT, CONCATENATE, COUNT, COUNTA, COUNTBLANK, COUNTIF, COUNTIFS, DATE, DAY, EDATE, EOMONTH, EXACT, EXP, FIND, FLOOR, HLOOKUP, IF, IFERROR, IFNA, IFS, INDEX, INT, IRR, ISBLANK, ISERROR, ISLOGICAL, ISNA, ISNUMBER, ISTEXT, LARGE, LEFT, LEN, LN, LOG, LOG10, LOWER, MATCH, MAX, MAXIFS, MEDIAN, MID, MIN, MINIFS, MOD, MONTH, NOT, NPV, OR, PMT, POWER, PRODUCT, PROPER, PV, REPLACE, REPT, RIGHT, ROUND, ROUNDDOWN, ROUNDUP, SEARCH, SIGN, SMALL, SQRT, SUBSTITUTE, SUM, SUMIF, SUMIFS, SUMPRODUCT, TRIM, TRUNC, UPPER, VALUE, VLOOKUP, XLOOKUP, YEAR)
- VBA macros are detected but not converted
- Array formulas, LAMBDA, external links, and volatile functions are not supported
- The proof shows equivalence for the tested scenarios; it does not guarantee correctness of the original spreadsheet

## Tips

- Start with a small, well-tested spreadsheet to verify the workflow
- Review the inputs and outputs carefully in Step 1
- If proof scenarios fail, review the counterexamples in `proof.json`
- Generated code has no runtime dependency on HyperFormula or SheetJS
- The generated code compiles with `tsc --strict`
