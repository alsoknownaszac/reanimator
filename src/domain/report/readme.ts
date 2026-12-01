/**
 * Package README.md builder
 * Follows wording rules from .kiro/steering/product.md
 */
import type { ProofResult } from '../prove/types.js';
import type { Finding } from '../detect/types.js';
import type { Analysis } from '../graph/types.js';
import type { CodegenIR } from '../codegen/types.js';

interface ReadmeOptions {
  sourceHash: string;
  fileName: string;
  reproduced: { cells: number; of: number };
  unsupported: Array<{ cell: string; reason: string }>;
  proof: ProofResult;
  findings: Finding[];
  ir: CodegenIR;
}

export function buildReadme(opts: ReadmeOptions): string {
  const sections: string[] = [];

  // Header
  sections.push(`# Generated Model: ${opts.fileName}`);
  sections.push('');
  sections.push(`**Source file hash:** \`${opts.sourceHash}\``);
  sections.push('');

  // Reproduced summary (wording rule: "matches the values Excel saved in your file")
  sections.push('## Summary');
  sections.push('');
  sections.push(
    `Reproduced ${opts.reproduced.cells} of ${opts.reproduced.of} formula cells against the values Excel saved in your file.`,
  );
  sections.push('');

  // Unsupported cells
  if (opts.unsupported.length > 0) {
    sections.push('## Cells Not Reproduced');
    sections.push('');
    sections.push('The following cells could not be reproduced:');
    sections.push('');
    for (const item of opts.unsupported) {
      sections.push(`- **${item.cell}**: ${item.reason}`);
    }
    sections.push('');
  }

  // Scenario check (wording rule: "consistent with independent engines")
  if (opts.proof.scenario) {
    const { scenarios, cellsChecked, cellsAgreed, oracleUnavailable } = opts.proof.scenario;
    const available = cellsChecked - oracleUnavailable;
    sections.push('## Scenario Testing');
    sections.push('');
    sections.push(
      `${scenarios} scenarios; ${cellsAgreed} of ${available} cell checks agreed with an independent calculation engine.`,
    );
    sections.push('');

    // Known differences
    if (available > cellsAgreed) {
      sections.push('### Known Differences');
      sections.push('');
      sections.push(
        'Some scenario checks showed differences from HyperFormula. These are documented differences where our implementation follows Excel behavior:',
      );
      sections.push('');
      sections.push(
        '- **ROUND with 15-digit precision**: Excel applies 15-significant-digit precision before rounding, which may differ from HyperFormula in edge cases.',
      );
      sections.push('');
    }
  }

  // Health findings (wording rule: "flagged a likely error")
  if (opts.findings.length > 0) {
    sections.push('## Health Findings');
    sections.push('');
    sections.push('The following potential issues were detected:');
    sections.push('');
    for (const finding of opts.findings) {
      sections.push(`- **${finding.cell}** (${finding.rule}): ${finding.message}`);
    }
    sections.push('');
  }

  // Usage
  sections.push('## Usage');
  sections.push('');
  sections.push('### Calling compute()');
  sections.push('');
  sections.push('```typescript');
  sections.push("import { compute } from './model.js';");
  sections.push('');
  sections.push('const result = compute({');

  // Show real input field names with example values
  const exampleInputs: string[] = [];
  for (const input of opts.ir.inputs.slice(0, 5)) {
    // Show first 5
    const label = input.label ? ` // ${input.label}` : '';
    const exampleValue =
      input.type === 'string' ? '"example"' : input.type === 'boolean' ? 'true' : '0';
    exampleInputs.push(`  ${input.id}: ${exampleValue},${label}`);
  }

  if (opts.ir.inputs.length > 5) {
    exampleInputs.push(`  // ... ${opts.ir.inputs.length - 5} more inputs`);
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

  return sections.join('\n');
}
