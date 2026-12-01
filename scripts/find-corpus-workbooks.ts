/**
 * Find largest working corpus files
 * Usage: tsx scripts/find-corpus-workbooks.ts <baseUrl>
 */
import * as XLSX from 'xlsx';
import { readFileSync, readdirSync, copyFileSync, statSync } from 'fs';
import { join } from 'path';
import { uploadWorkbook } from './lib/upload.js';

interface CorpusFile {
  path: string;
  name: string;
  formulas: number;
  bytes: number;
  success: boolean;
  error?: string;
}

async function testFile(
  baseUrl: string,
  filePath: string,
): Promise<{ success: boolean; error?: string; id?: string }> {
  try {
    // Convert XLS to XLSX in memory
    const wb = XLSX.readFile(filePath);
    const xlsxBuffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const fileName = filePath.split('/').pop()?.replace('.xls', '.xlsx') || 'test.xlsx';

    // Try to upload and analyze
    const { id, status, body } = await uploadWorkbook(baseUrl, xlsxBuffer, fileName);
    if (status !== 201) {
      return { success: false, error: body?.error?.code || `HTTP ${status}` };
    }

    // Try to reanimate with minimal scenarios
    const response = await fetch(`${baseUrl}/v1/analyses/${id}/reanimate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenarios: 5 }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return {
        success: false,
        error: (errorData as any).error?.code || `Reanimate ${response.status}`,
      };
    }

    return { success: true, id };
  } catch (err: any) {
    return { success: false, error: err.message || 'Unknown error' };
  }
}

function countFormulas(filePath: string): number {
  try {
    const wb = XLSX.readFile(filePath, { cellFormula: true });
    let count = 0;
    wb.SheetNames.forEach((sn) => {
      const ws = wb.Sheets[sn];
      if (!ws) return;
      Object.keys(ws).forEach((addr) => {
        if (addr[0] !== '!' && ws[addr]?.f) count++;
      });
    });
    return count;
  } catch (err) {
    // Skip files that can't be read
    return 0;
  }
}

async function main() {
  const baseUrl = process.argv[2] || 'http://localhost:3000';
  console.log(`Testing corpus files against ${baseUrl}...\n`);

  const corpusDir = 'spike/data/nuix';
  const files = readdirSync(corpusDir).filter((f) => f.endsWith('.xls'));

  console.log(`Found ${files.length} XLS files in corpus`);
  console.log(`Analyzing formula counts (this may take a minute)...`);

  // First pass: count formulas and filter to reasonable sizes
  const candidates: Array<{ path: string; name: string; formulas: number; bytes: number }> = [];
  let analyzed = 0;
  for (const file of files) {
    const path = join(corpusDir, file);
    analyzed++;
    if (analyzed % 100 === 0) {
      process.stderr.write(`${analyzed}...`);
    }
    const formulas = countFormulas(path);
    if (formulas > 100 && formulas < 20000) {
      const bytes = statSync(path).size;
      candidates.push({ path, name: file, formulas, bytes });
    }
  }
  process.stderr.write('\n');

  console.log(`Found ${candidates.length} files with 100-20k formulas`);

  // Sort by formula count and take top candidates
  candidates.sort((a, b) => b.formulas - a.formulas);
  const topCandidates = candidates.slice(0, 20);

  console.log(`\nTesting top ${topCandidates.length} candidates (100-20k formulas)...\n`);

  const results: CorpusFile[] = [];
  for (let i = 0; i < topCandidates.length; i++) {
    const candidate = topCandidates[i]!;
    process.stdout.write(
      `[${i + 1}/${topCandidates.length}] ${candidate.name} (${candidate.formulas} formulas)... `,
    );

    const result = await testFile(baseUrl, candidate.path);
    results.push({
      ...candidate,
      success: result.success,
      error: result.error,
    });

    if (result.success) {
      console.log('✓ SUCCESS');
    } else {
      console.log(`✗ ${result.error}`);
    }
  }

  // Find top 3 successful
  const successful = results.filter((r) => r.success).slice(0, 3);

  console.log(`\n=== Top 3 Successful Files ===\n`);
  successful.forEach((f, idx) => {
    console.log(`${idx + 1}. ${f.name}`);
    console.log(`   Formulas: ${f.formulas}`);
    console.log(`   Size: ${(f.bytes / 1024).toFixed(1)} KB`);
    console.log();

    // Copy to tmp/large with XLSX extension
    const outName = `real-${idx + 1}-${f.name.replace('.xls', '.xlsx')}`;
    const outPath = join('tmp', 'large', outName);

    // Convert and copy
    const wb = XLSX.readFile(f.path);
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    copyFileSync(f.path, outPath.replace('.xlsx', '.xls')); // Keep original XLS too
    require('fs').writeFileSync(outPath, buffer);
    console.log(`   Copied to: ${outPath}`);
    console.log();
  });

  if (successful.length === 0) {
    console.log('No successful files found. Check server logs.');
    process.exit(1);
  }

  console.log('✓ Done');
}

main().catch(console.error);
