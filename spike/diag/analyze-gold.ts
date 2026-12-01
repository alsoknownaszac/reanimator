/**
 * Analyze all GOLD fixtures and generate report
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { analyze } from '../src/domain/graph/analyze.js';

const fixtures = [
  'GOLD-01-pricing',
  'GOLD-02-loan',
  'GOLD-03-payroll',
  'GOLD-04-errors',
  'GOLD-05-unsupported',
];

let report = '# GOLD Fixture Analysis\n\n';

for (const name of fixtures) {
  const path = join(process.cwd(), 'demo', `${name}.xlsx`);
  const bytes = readFileSync(path);
  const workbook = parseWorkbook(bytes);
  const analysis = analyze(workbook);

  report += `## ${name}\n\n`;
  report += `- **Formula cells**: ${workbook.formulaCellCount}\n`;
  report += `- **Supported**: ${analysis.supportedFormulas.length}\n`;
  report += `- **Unsupported**: ${analysis.unsupportedFormulas.length}\n`;
  report += `- **Inputs**: ${analysis.inputs.length}\n`;
  report += `- **Outputs**: ${analysis.outputs.length}\n`;
  report += `- **Topo order length**: ${analysis.topoOrder.length}\n`;

  if (analysis.unsupportedFormulas.length > 0) {
    report += '\n**Unsupported reasons:**\n\n';
    const reasons = new Map<string, number>();
    for (const { reason } of analysis.unsupportedFormulas) {
      const key = reason.code + (reason.message ? `: ${reason.message}` : '');
      reasons.set(key, (reasons.get(key) || 0) + 1);
    }
    for (const [code, count] of reasons) {
      report += `- ${code} (${count} cells)\n`;
    }
  }

  report += '\n';
}

writeFileSync('docs/evidence/gold-analysis.md', report);
console.log('✓ Analysis written to docs/evidence/gold-analysis.md');
console.log(report);
