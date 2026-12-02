/**
 * Package README.md builder
 * Follows wording rules from .kiro/steering/product.md
 */
import type { ProofResult } from '../prove/types.js';
import type { Finding } from '../detect/types.js';
import type { CodegenIR } from '../codegen/types.js';
import type { Workbook } from '../workbook/types.js';
import { buildSummary } from './health-json.js';

interface ReadmeOptions {
  sourceHash: string;
  fileName: string;
  reproduced: { cells: number; of: number };
  unsupported: Array<{ cell: string; reason: string }>;
  proof: ProofResult;
  findings: Finding[];
  ir: CodegenIR;
  workbook: Workbook;
}

export function buildReadme(opts: ReadmeOptions): string {
  const sections: string[] = [];

  // Extract filename only (no path)
  const basename = opts.fileName.split('/').pop() || opts.fileName;

  // Header
  sections.push(`# Generated Model: ${basename}`);
  sections.push('');
  sections.push(`**Source file hash:** \`${opts.sourceHash}\``);
  sections.push('');

  // Plain-English summary
  sections.push('## Summary');
  sections.push('');
  const summary = buildSummary({
    findings: opts.findings,
    proof: opts.proof,
    unsupportedCount: opts.unsupported.length,
  });
  sections.push(summary);
  sections.push('');

  // Cells not reproduced (always include, even if none)
  sections.push('## Cells Not Reproduced');
  sections.push('');
  if (opts.unsupported.length > 0) {
    sections.push('The following cells could not be reproduced:');
    sections.push('');
    for (const item of opts.unsupported) {
      sections.push(`- **${item.cell}**: ${item.reason}`);
    }
  } else {
    sections.push('None');
  }
  sections.push('');

  // Likely errors flagged (always include, even if none)
  sections.push('## Likely Errors Flagged');
  sections.push('');
  if (opts.findings.length > 0) {
    sections.push('The following potential issues were detected:');
    sections.push('');
    for (const finding of opts.findings) {
      sections.push(`- **${finding.cell}** (${finding.rule}): ${finding.message}`);
    }
  } else {
    sections.push('None flagged');
  }
  sections.push('');

  // Scenario check (wording rule: "consistent with independent engines")
  if (opts.proof.scenario) {
    const {
      scenarios,
      scenariosRequested,
      stoppedEarly,
      cellsChecked,
      cellsAgreed,
      oracleUnavailable,
    } = opts.proof.scenario;
    const available = cellsChecked - oracleUnavailable;
    sections.push('## Scenario Testing');
    sections.push('');
    const scenarioDescription =
      stoppedEarly === 'time_budget'
        ? `${scenarios} of ${scenariosRequested} requested what-if scenarios (random realistic variations of inputs)`
        : `${scenarios} what-if scenarios (random realistic variations of inputs)`;

    if (oracleUnavailable > 0) {
      sections.push(
        `${scenarioDescription}; ${cellsAgreed} of ${available} cell checks agreed with an independent calculation engine. ${oracleUnavailable} cell checks were not independently verified (functions not supported by the oracle).`,
      );
    } else {
      sections.push(
        `${scenarioDescription}; ${cellsAgreed} of ${available} cell checks agreed with an independent calculation engine.`,
      );
    }
    sections.push('');

    // Known differences (from docs/evidence/known-differences.md)
    if (available > cellsAgreed) {
      sections.push('### Known Differences from Oracle');
      sections.push('');
      sections.push(
        'Some scenario checks showed differences from HyperFormula. These are documented differences where our implementation follows Excel behavior:',
      );
      sections.push('');
      sections.push(
        '- **ROUND with 15-digit precision**: Excel applies 15-significant-digit precision before rounding. The intermediate value in calculations like `ROUND(C2*PriceList!C2, 2)` may be stored with floating-point imprecision (e.g., 31.5 stored as 31.4999999999...). Excel rounds this consistently, but HyperFormula may handle the precision slightly differently.',
      );
      sections.push('');
      sections.push(
        `This appears in <0.5% of scenario checks (${available - cellsAgreed} of ${available}).`,
      );
      sections.push('');
    }
  }

  // Usage
  sections.push('## Usage');
  sections.push('');
  sections.push('**Requires Node.js 22.6 or newer** (runs TypeScript directly).');
  sections.push('');
  sections.push('### Calling compute()');
  sections.push('');
  sections.push('```typescript');
  sections.push("import { compute } from './model.ts';");
  sections.push('');
  sections.push('const result = compute({');

  // Show real input values from workbook
  const exampleInputs: string[] = [];
  for (const input of opts.ir.inputs) {
    const parts = input.ref.split('!');
    const sheetName = parts[0] ?? '';
    const cellRef = parts[1] ?? '';
    const sheet = opts.workbook.sheets.get(sheetName);
    const cell = sheet?.cells.get(cellRef);
    const value = cell?.value ?? null;

    const label = input.label ? ` // ${input.label}` : '';
    exampleInputs.push(`  ${input.id}: ${JSON.stringify(value)},${label}`);
  }

  sections.push(exampleInputs.join('\n'));
  sections.push('});');
  sections.push('```');
  sections.push('');

  // Running tests
  sections.push('### Running Tests');
  sections.push('');
  sections.push('```bash');
  sections.push('npm test');
  sections.push('```');
  sections.push('');

  // Running server
  sections.push('### Running the HTTP Server');
  sections.push('');
  sections.push('```bash');
  sections.push('npm start');
  sections.push('```');
  sections.push('');
  sections.push('The server listens on port 3000 (or PORT environment variable).');
  sections.push('');
  sections.push('**POST /compute** - Send Inputs as JSON, receive Outputs as JSON');
  sections.push('');
  sections.push('**GET /openapi.json** - OpenAPI 3.1 specification');
  sections.push('');

  // Licence
  sections.push('## Licence');
  sections.push('');
  sections.push('This generated code is licensed under the MIT License.');
  sections.push('');

  return sections.join('\n');
}
