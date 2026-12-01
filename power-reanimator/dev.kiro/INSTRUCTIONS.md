# Reanimator Power

Turn your spreadsheet into owned, documented API code, with proof it matches Excel.

## What it does

Reanimator converts Excel spreadsheets (.xlsx, .xls) into TypeScript code and proves the generated code reproduces the spreadsheet formulas:

1. **Analyze**: Extracts sheets, formulas, inputs, outputs, and detects unsupported constructs
2. **Prove**: Runs equivalence checks against cached values and thousands of generated scenarios
3. **Generate**: Outputs TypeScript code, tests, proof results, and health findings
4. **Detect**: Flags likely errors in the original spreadsheet (hardcoded constants, odd formulas)

## When to use

- Converting business-critical spreadsheets into maintainable code
- Verifying formula correctness before migration
- Generating API endpoints from calculation logic
- Auditing spreadsheet health

## Tools provided

- `reanimate_analyze`: Extract structure and formulas
- `reanimate_prove`: Generate code and prove equivalence (cached values + property-based scenarios)
- `reanimate_generate`: Write TypeScript package with tests and proof artifacts

## Workflow

Use the `reanimate` skill for the full guided workflow:

1. Analyze the spreadsheet and confirm inputs/outputs with the user
2. Prove equivalence (reports: "reproduced X of Y formula cells against the values Excel saved in your file")
3. Review health findings (if any)
4. Generate the TypeScript package on request
5. Suggest running the generated tests

## Wording rules (mandatory)

When reporting results, always use:

- "reproduced X of Y formula cells against the values Excel saved in your file"
- "consistent with [engine] across N scenarios"
- "flagged a likely error" (never "found a bug")

Never say:

- "100% identical to Excel"
- "proves your spreadsheet is correct"

## Limitations

- Max file size: 10 MB
- Supported functions: SUM, IF, ROUND, AVERAGE, SUMIF, ABS, MIN, MAX, AND, PMT, PV, LEFT, RIGHT, LEN, FIND, VLOOKUP, EDATE (17 functions)
- VBA macros detected but not converted
- No support for array formulas, LAMBDA, external links
