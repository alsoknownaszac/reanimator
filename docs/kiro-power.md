# Reanimator Kiro Power

The Reanimator Kiro Power enables Kiro to analyze, prove, and generate TypeScript code from Excel spreadsheets directly within your workflow.

## What it provides

**MCP Tools:**

- `reanimate_analyze`: Extract spreadsheet structure, formulas, inputs, and outputs
- `reanimate_prove`: Generate TypeScript code and prove equivalence (cached values + property-based scenarios)
- `reanimate_generate`: Write a complete TypeScript package with tests and proof artifacts

**Skill:**

- `reanimate`: Guided workflow from analysis through code generation, with wording-rule compliance

**Hook:**

- Monitors `.xlsx` and `.xls` file saves and suggests re-running proof checks

## Installation

### Step 1: Clone and build

```bash
git clone https://github.com/alsoknownaszac/reanimator.git
cd reanimator
npm ci
npm run build
```

The MCP server will be built to `dist/power/server.js`.

### Step 2: Install the Power in Kiro

1. Open Kiro
2. Open the **Powers** panel (⌘P → "Powers")
3. Click **Add Custom Power**
4. Select **Import power from a folder**
5. Navigate to `reanimator/power-reanimator/` and select it
6. Kiro will register the power and activate it when you use keywords like "spreadsheet", "excel", "reanimate", or "formulas".

**Important:** After installation, you must update the MCP server path:

1. Open the **MCP Servers** panel in Kiro
2. Find the server `power-power-reanimator-reanimator`
3. Edit the configuration and change the path in `args` from the placeholder to the absolute path: `/Users/yourname/path/to/reanimator/dist/power/server.js`
4. Click **Retry** to reconnect

The server automatically detects the workspace from Kiro's environment. It does not depend on the current working directory.

## 2-Minute Walkthrough

### Setup

1. Place a test spreadsheet (e.g., `demo/GOLD-01-pricing.xlsx`) in your workspace
2. Open Kiro in that workspace

### Prompt 1: Analyze

```
Analyze the spreadsheet demo/GOLD-01-pricing.xlsx using Reanimator
```

Kiro will:

- Activate the Reanimator power (you'll see it load)
- Call `reanimate_analyze`
- Show you the sheets, inputs, outputs, and functions used

Review the inputs and outputs. Confirm they match your expectations.

### Prompt 2: Prove

```
Prove equivalence with 100 scenarios
```

Kiro will:

- Call `reanimate_prove` with `scenarios: 100`
- Report: "Reproduced X of Y formula cells against the values Excel saved in your file. Generated code is consistent with HyperFormula across N of M cell evaluations in P scenarios."
- Show any health findings (likely errors flagged)

### Prompt 3: Generate

```
Generate the TypeScript package into ./output-gold-01/
```

Kiro will:

- Call `reanimate_generate` with `outDir: "output-gold-01"`
- Write `model.ts`, `model.test.ts`, `proof.json`, `health.json`, `README.md`, `package.json`, `server.ts`
- Report the files created

### Prompt 4: Test

```
Install dependencies and run tests in ./output-gold-01/
```

Kiro will:

- Run `npm install`
- Run `npm test`
- Show you the test results (should pass, confirming the generated code matches)

## Hook behavior

After installation, whenever you save a `.xlsx` or `.xls` file in the workspace, Kiro will offer to re-run the proof and report if the reproduced count changed. This helps you track regressions when the spreadsheet is updated.

## Wording Rules

The power enforces product wording rules:

- ✅ "reproduced X of Y formula cells against the values Excel saved in your file"
- ✅ "flagged a likely error"
- ❌ Never "100% identical to Excel"
- ❌ Never "proves your spreadsheet is correct"

Kiro's responses will follow these rules when using the Reanimator tools.

## Limits

- **File size**: 10 MB max
- **Supported functions**: SUM, IF, ROUND, AVERAGE, SUMIF, ABS, MIN, MAX, AND, PMT, PV, LEFT, RIGHT, LEN, FIND, VLOOKUP, EDATE (17 functions)
- **Not supported**: VBA macros (detected but not converted), array formulas, LAMBDA, GROUPBY, external links
- **Proof scope**: The proof shows equivalence for tested scenarios. It does not guarantee the original spreadsheet is correct.

## Troubleshooting

**Power not activating:**

- Use a keyword: "spreadsheet", "excel", "reanimate"
- Check the Powers panel to see if Reanimator is listed and enabled

**MCP server not found:**

- Verify the path in Kiro's MCP Servers panel points to the absolute path of `dist/power/server.js` (e.g., `/Users/yourname/projects/reanimator/dist/power/server.js`)
- Ensure `dist/power/server.js` exists (`npm run build` if missing)
- The server detects the workspace from `MCP_WORKSPACE` or `KIRO_WORKSPACE` environment variables passed by Kiro. If neither is set, it falls back to the current working directory.

**Path errors:**

- All file paths must be relative to the workspace root
- Paths outside the workspace are refused for security

**File too large:**

- Limit is 10 MB. Split large spreadsheets or remove unused sheets.

**Many unsupported formulas:**

- Review the functions used. If critical functions are unsupported, Reanimator may not be suitable for that spreadsheet yet.

## Example session transcript

```
You: Analyze demo/GOLD-01-pricing.xlsx

Kiro: [Activates Reanimator power]
Analyzing demo/GOLD-01-pricing.xlsx...

**Sheets**: PriceList, Invoice
**Formula cells**: 12
**Inputs** (9):
  - pricelist_b2 (PriceList!B2): Widget, value 10.5
  - pricelist_c2 (PriceList!C2): Tax Rate, value 0.08
  ...
**Outputs** (3):
  - invoice_c6 (Invoice!C6): `=PriceList!B2*(1+PriceList!C2)`
  ...
**Functions used**: SUM, IF, ROUND

Do these inputs and outputs match your expectations?

You: Yes, prove it with 200 scenarios

Kiro: Running proof with 200 scenarios...

Reproduced 12 of 12 formula cells against the values Excel saved in your file. Generated code is consistent with HyperFormula across 2400 of 2400 cell evaluations in 200 generated scenarios.

No likely errors flagged.

You: Generate into ./my-pricing-model/

Kiro: Generating TypeScript package...

**Files created in ./my-pricing-model/**:
- model.ts (2.1 KB)
- model.test.ts (1.3 KB)
- proof.json (890 bytes)
- health.json (45 bytes)
- README.md (412 bytes)
- package.json (187 bytes)
- server.ts (145 bytes)

Next steps:
1. `cd my-pricing-model && npm install`
2. `npm test` to verify
3. Import the functions in your app

You: Run the tests

Kiro: [Runs npm test in ./my-pricing-model/]

✓ All tests passed (12 tests)

Your generated model matches the spreadsheet.
```

## Repository structure for reference

```
reanimator/
├── power-reanimator/           # Power package (import this folder)
│   ├── plugin.json             # Manifest
│   ├── mcp.json                # MCP server config
│   ├── dev.kiro/
│   │   └── INSTRUCTIONS.md     # Power overview
│   └── skills/
│       └── reanimate/
│           └── SKILL.md        # Guided workflow
├── .kiro/hooks/
│   └── reanimator-on-save.json # Save hook
├── src/power/
│   └── server.ts               # MCP server implementation
└── dist/power/
    └── server.js               # Built MCP server (stdio)
```
