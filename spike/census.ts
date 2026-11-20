/**
 * Function census script - Task B (R2)
 * Processes all available corpus files and counts function usage
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { loadWorkbook } from './lib/loader.js';

interface FunctionStats {
  cells: number;
  files: Set<string>;
}

interface CensusOutput {
  source: string;
  processedDate: string;
  sampleSize: null; // Indicates full corpus
  sampleOnly: false;
  totalFiles: number;
  filesWithFormulas: number;
  totalFormulaCells: number;
  uniqueFormulas: number;
  functions: Array<{
    name: string;
    cells: number;
    cellsPct: number;
    files: number;
    cumulativePct: number;
  }>;
}

/**
 * Strip string literals from a formula before tokenizing
 */
function stripStringLiterals(formula: string): string {
  return formula.replace(/"[^"]*"/g, '""');
}

/**
 * Extract function names from a formula
 */
function extractFunctionNames(formula: string): string[] {
  const cleaned = stripStringLiterals(formula);
  const regex = /\b([A-Z][A-Z0-9_.]*)\s*\(/gi;
  const matches = [...cleaned.matchAll(regex)];

  return matches
    .map((match) => {
      const name = match[1];
      if (!name) return '';
      let funcName = name.toUpperCase();
      if (funcName.startsWith('_XLFN.')) {
        funcName = funcName.substring(6);
      }
      return funcName;
    })
    .filter((n) => n.length > 0);
}

/**
 * Main census execution
 */
async function main() {
  const rootDir = path.resolve(import.meta.dirname, '..');
  const corpusDir = path.join(rootDir, 'spike/data');
  const outDir = path.join(rootDir, 'spike/out');
  const manifestPath = path.join(outDir, 'corpus-manifest.json');
  const censusJsonPath = path.join(outDir, 'census.json');
  const censusMdPath = path.join(outDir, 'census.md');
  const errorsLogPath = path.join(outDir, 'census-errors.log');

  // Ensure output directory exists
  fs.mkdirSync(outDir, { recursive: true });

  // Read manifest to get source info
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

  console.log('Starting function census...');
  console.log(`Corpus directory: ${corpusDir}`);
  console.log(`Source: ${manifest.source} (${manifest.archive})`);

  // Enumerate all files in corpus
  const allFiles: string[] = [];
  function walk(dir: string) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      // Skip .git directories
      if (entry.name === '.git') continue;

      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else {
        // Only include files with spreadsheet extensions
        const ext = path.extname(entry.name).toLowerCase();
        if (ext === '.xls' || ext === '.xlsx' || ext === '.xlsb' || ext === '.xlsm') {
          allFiles.push(fullPath);
        }
      }
    }
  }

  if (!fs.existsSync(corpusDir)) {
    console.error(`Error: Corpus directory not found: ${corpusDir}`);
    console.error('Run scripts/fetch-corpus.sh first');
    process.exit(1);
  }

  // Only walk the nuix subdirectory (not the git repo)
  const nuixDir = path.join(corpusDir, 'nuix');
  if (fs.existsSync(nuixDir)) {
    walk(nuixDir);
  } else {
    // Fallback to walking all of corpusDir if nuix doesn't exist
    walk(corpusDir);
  }

  console.log(`Found ${allFiles.length} total files`);

  // Process all files (already filtered by extension during walk)
  console.log(`Spreadsheet files to process: ${allFiles.length}`);

  // Sort alphabetically for deterministic ordering
  allFiles.sort();

  // Process all files
  const functionStats = new Map<string, FunctionStats>();
  const uniqueFormulas = new Set<string>();
  let totalFormulaCells = 0;
  let filesWithFormulas = 0;
  const errors: string[] = [];

  for (let i = 0; i < allFiles.length; i++) {
    const filePath = allFiles[i];
    if (!filePath) continue;
    const fileName = path.basename(filePath);

    if (i % 50 === 0) {
      console.log(`Processing file ${i + 1}/${allFiles.length}: ${fileName}`);
    }

    try {
      const { formulas } = loadWorkbook(filePath);

      if (formulas.length > 0) {
        filesWithFormulas++;
      }

      for (const formula of formulas) {
        uniqueFormulas.add(formula);
        totalFormulaCells++;

        const functionNames = extractFunctionNames(formula);

        if (functionNames.length === 0) {
          // No recognizable functions - could be a cell reference only or unparseable
          // Count as UNPARSEABLE if it starts with = but has no functions
          if (formula.startsWith('=') || formula.startsWith('+')) {
            errors.push(`Unparseable formula in ${fileName}: ${formula.substring(0, 100)}`);
          }
        }

        for (const funcName of functionNames) {
          const stats = functionStats.get(funcName) || { cells: 0, files: new Set<string>() };
          stats.cells++;
          stats.files.add(fileName);
          functionStats.set(funcName, stats);
        }
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      errors.push(`Error processing ${fileName}: ${errorMsg}`);
    }
  }

  console.log(`Total formula cells: ${totalFormulaCells}`);
  console.log(`Unique formulas: ${uniqueFormulas.size}`);
  console.log(`Unique functions: ${functionStats.size}`);

  // Write errors log
  if (errors.length > 0) {
    fs.writeFileSync(errorsLogPath, errors.join('\n'), 'utf-8');
    console.log(`Logged ${errors.length} errors to ${errorsLogPath}`);
  }

  // Convert to array and sort by cells descending
  const functions = Array.from(functionStats.entries())
    .map(([name, stats]) => ({
      name,
      cells: stats.cells,
      cellsPct: (stats.cells / totalFormulaCells) * 100,
      files: stats.files.size,
    }))
    .sort((a, b) => b.cells - a.cells);

  // Compute cumulative percentages
  let cumulative = 0;
  const functionsWithCumulative = functions.map((f) => {
    cumulative += f.cells;
    return {
      ...f,
      cumulativePct: (cumulative / totalFormulaCells) * 100,
    };
  });

  // Build output
  const censusOutput: CensusOutput = {
    source: manifest.source,
    processedDate: new Date().toISOString(),
    sampleSize: null, // Full corpus
    sampleOnly: false,
    totalFiles: allFiles.length,
    filesWithFormulas: filesWithFormulas,
    totalFormulaCells,
    uniqueFormulas: uniqueFormulas.size,
    functions: functionsWithCumulative,
  };

  // Write JSON
  fs.writeFileSync(censusJsonPath, JSON.stringify(censusOutput, null, 2), 'utf-8');
  console.log(`Wrote census.json to ${censusJsonPath}`);

  // Write Markdown table
  const mdLines: string[] = [];
  mdLines.push('# Function Census');
  mdLines.push('');
  mdLines.push(`**Source**: ${censusOutput.source}`);
  mdLines.push(`**Processed**: ${censusOutput.processedDate}`);
  mdLines.push(`**Files with formulas**: ${censusOutput.filesWithFormulas}`);
  mdLines.push(`**Total formula cells**: ${censusOutput.totalFormulaCells.toLocaleString()}`);
  mdLines.push(`**Unique formulas**: ${censusOutput.uniqueFormulas.toLocaleString()}`);
  mdLines.push(`**Unique functions**: ${censusOutput.functions.length}`);
  mdLines.push('');
  mdLines.push('## Function Usage');
  mdLines.push('');
  mdLines.push('| Rank | Function | Cells | % of Cells | Files | Cumulative % |');
  mdLines.push('|------|----------|-------|------------|-------|--------------|');

  for (let i = 0; i < functionsWithCumulative.length; i++) {
    const f = functionsWithCumulative[i];
    if (!f) continue;
    mdLines.push(
      `| ${i + 1} | ${f.name} | ${f.cells.toLocaleString()} | ${f.cellsPct.toFixed(2)}% | ${f.files} | ${f.cumulativePct.toFixed(2)}% |`,
    );
  }

  fs.writeFileSync(censusMdPath, mdLines.join('\n'), 'utf-8');
  console.log(`Wrote census.md to ${censusMdPath}`);

  console.log('\nTop 10 functions by cell count:');
  for (let i = 0; i < Math.min(10, functionsWithCumulative.length); i++) {
    const f = functionsWithCumulative[i];
    if (!f) continue;
    console.log(
      `  ${i + 1}. ${f.name}: ${f.cells.toLocaleString()} cells (${f.cellsPct.toFixed(2)}%)`,
    );
  }

  console.log('\nCensus complete!');
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
