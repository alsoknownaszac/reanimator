/**
 * Analyze 20 corpus files
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { analyze } from '../src/domain/graph/analyze.js';

const CORPUS_DIR = 'spike/data/nuix';

try {
  const files = readdirSync(CORPUS_DIR)
    .filter((f) => f.endsWith('.xls') || f.endsWith('.xlsx'))
    .slice(0, 20);

  let totalFormulas = 0;
  let totalSupported = 0;
  let totalUnsupported = 0;
  const reasonCounts = new Map<string, number>();

  console.log(`Analyzing ${files.length} corpus files...\n`);

  for (const file of files) {
    try {
      const path = join(CORPUS_DIR, file);
      const bytes = readFileSync(path);
      const workbook = parseWorkbook(bytes);
      const analysis = analyze(workbook);

      totalFormulas += workbook.formulaCellCount;
      totalSupported += analysis.supportedFormulas.length;
      totalUnsupported += analysis.unsupportedFormulas.length;

      for (const { reason } of analysis.unsupportedFormulas) {
        const key = reason.code;
        reasonCounts.set(key, (reasonCounts.get(key) || 0) + 1);
      }
    } catch (e) {
      console.error(`Failed to analyze ${file}:`, e instanceof Error ? e.message : e);
    }
  }

  const supportedPct =
    totalFormulas > 0 ? ((totalSupported / totalFormulas) * 100).toFixed(1) : '0';

  console.log(`\n=== Corpus Analysis (${files.length} files) ===\n`);
  console.log(`Total formula cells: ${totalFormulas}`);
  console.log(`Supported: ${totalSupported} (${supportedPct}%)`);
  console.log(`Unsupported: ${totalUnsupported}`);

  console.log(`\nTop 5 unsupported reasons:`);
  const sorted = Array.from(reasonCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  for (const [reason, count] of sorted) {
    console.log(`  ${reason}: ${count} cells`);
  }
} catch (e) {
  console.error('Error:', e);
}
