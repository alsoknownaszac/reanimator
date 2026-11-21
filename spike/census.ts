/**
 * Function census script - Task B (R3)
 * Processes all available corpus files and counts function usage
 * Includes function classification, HyperFormula support, and coverage curve
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { loadWorkbook } from './lib/loader.js';
import { extractAndCountFunctions, computeCoverageCurve } from './lib/census-lib.js';

interface CensusOutput {
  source: string;
  processedDate: string;
  sampleSize: null; // Indicates full corpus
  sampleOnly: false;
  totalFiles: number;
  filesWithFormulas: number;
  totalFormulaCells: number;
  formulaCellsWithNoFunction: number;
  uniqueFormulas: number;
  functions: Array<{
    name: string;
    cells: number;
    cellsPct: number;
    files: number;
    cumulativePct: number;
    classification: 'excel' | 'custom' | 'tokenizer-artifact' | 'unknown';
    hyperformulaSupported: boolean;
  }>;
  coverageCurve: Array<{
    topN: number;
    cellCoveragePct: number;
    fileCoveragePct: number;
  }>;
  classificationCounts: {
    excel: number;
    custom: number;
    'tokenizer-artifact': number;
  };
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

  // Process all files - build up function counts manually since we have multiple files
  const functionStats = new Map<
    string,
    {
      cells: number;
      files: Set<string>;
      classification: 'excel' | 'custom' | 'tokenizer-artifact';
      hfSupported: boolean;
    }
  >();
  const uniqueFormulas = new Set<string>();
  const formulasPerFile = new Map<string, string[]>(); // For coverage computation
  let totalFormulaCells = 0;
  let formulaCellsWithNoFunction = 0;
  let filesWithFormulas = 0;
  const errors: string[] = [];

  // Get HyperFormula function list
  const { HyperFormula } = await import('hyperformula');
  const hfInstance = HyperFormula.buildEmpty({ licenseKey: 'gpl-v3' });
  const hfFunctions = new Set<string>(
    hfInstance.getRegisteredFunctionNames().map((name: string) => name.toUpperCase()),
  );
  console.log(`HyperFormula supports ${hfFunctions.size} functions`);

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
        // Store formulas for coverage computation
        formulasPerFile.set(fileName, formulas);
      }

      // Process formulas from this file using census-lib
      const fileResult = extractAndCountFunctions(formulas, fileName, hfFunctions);

      // Merge into global stats
      totalFormulaCells += fileResult.totalCells;
      formulaCellsWithNoFunction += fileResult.formulaCellsWithNoFunction;

      for (const formula of formulas) {
        uniqueFormulas.add(formula);
      }

      // Merge function counts
      for (const fc of fileResult.functions) {
        const existing = functionStats.get(fc.name);
        if (existing) {
          existing.cells += fc.cells;
          // Add all files from this result (fc.files is count, we need actual file set)
          existing.files.add(fileName);
        } else {
          functionStats.set(fc.name, {
            cells: fc.cells,
            files: new Set([fileName]),
            classification: fc.classification,
            hfSupported: fc.hyperformulaSupported,
          });
        }
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      errors.push(`Error processing ${fileName}: ${errorMsg}`);
    }
  }

  console.log(`Total formula cells: ${totalFormulaCells}`);
  console.log(`Unique formulas: ${uniqueFormulas.size}`);
  console.log(`Functions found: ${functionStats.size}`);
  console.log(`Formula cells with no function: ${formulaCellsWithNoFunction}`);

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
      classification: stats.classification,
      hyperformulaSupported: stats.hfSupported,
    }))
    .sort((a, b) => b.cells - a.cells);

  // Verify classification counts add up
  const classificationCounts = {
    excel: functions.filter((f) => f.classification === 'excel').length,
    custom: functions.filter((f) => f.classification === 'custom').length,
    'tokenizer-artifact': functions.filter((f) => f.classification === 'tokenizer-artifact').length,
  };
  const classificationTotal =
    classificationCounts.excel +
    classificationCounts.custom +
    classificationCounts['tokenizer-artifact'];

  console.log(
    `Classification counts: ${classificationCounts.excel} excel, ${classificationCounts.custom} custom, ${classificationCounts['tokenizer-artifact']} tokenizer-artifact`,
  );

  if (classificationTotal !== functions.length) {
    throw new Error(
      `Classification counts don't add up: ${classificationTotal} != ${functions.length}`,
    );
  }

  // Compute cumulative percentages
  let cumulative = 0;
  const functionsWithCumulative = functions.map((f) => {
    cumulative += f.cells;
    return {
      ...f,
      cumulativePct: (cumulative / totalFormulaCells) * 100,
    };
  });

  // Compute coverage curve for top-5, 10, 15, 20, 30, 40 Excel functions
  console.log('Computing coverage curve...');
  const topNs = [5, 10, 15, 20, 30, 40];

  // Get only Excel functions sorted by cells descending
  const topExcelFunctions = functionsWithCumulative
    .filter((f) => f.classification === 'excel')
    .map((f) => f.name);

  const coverageCurvePoints = computeCoverageCurve(formulasPerFile, topExcelFunctions, topNs);

  // Convert to output format
  const coverageCurve = coverageCurvePoints.map((point) => ({
    topN: point.topN,
    cellCoveragePct: point.formulaCellsCoveredPct,
    fileCoveragePct: point.filesWithHighCoveragePct,
  }));

  // Build output
  const censusOutput: CensusOutput = {
    source: manifest.source,
    processedDate: new Date().toISOString(),
    sampleSize: null, // Full corpus
    sampleOnly: false,
    totalFiles: allFiles.length,
    filesWithFormulas: filesWithFormulas,
    totalFormulaCells,
    formulaCellsWithNoFunction,
    uniqueFormulas: uniqueFormulas.size,
    functions: functionsWithCumulative,
    coverageCurve,
    classificationCounts,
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
  mdLines.push(
    `**Formula cells with no function**: ${censusOutput.formulaCellsWithNoFunction.toLocaleString()}`,
  );
  mdLines.push(`**Unique formulas**: ${censusOutput.uniqueFormulas.toLocaleString()}`);
  mdLines.push(`**Unique functions**: ${censusOutput.functions.length}`);
  mdLines.push('');
  mdLines.push('## Coverage Curve');
  mdLines.push('');
  mdLines.push('Percentage of formula cells and files covered by top-N Excel functions:');
  mdLines.push('');
  mdLines.push('| Top N Excel Functions | Cell Coverage % | File Coverage % (≥95%) |');
  mdLines.push('|-----------------------|-----------------|------------------------|');
  for (const point of censusOutput.coverageCurve) {
    mdLines.push(
      `| ${point.topN} | ${point.cellCoveragePct.toFixed(2)}% | ${point.fileCoveragePct.toFixed(2)}% |`,
    );
  }
  mdLines.push('');
  mdLines.push(
    '**Cell coverage**: % of ALL formula cells whose functions are all inside the top-N Excel function set (or have no functions).',
  );
  mdLines.push('');
  mdLines.push(
    '**File coverage**: % of files where ≥95% of formula cells meet the cell coverage criterion.',
  );
  mdLines.push('');
  mdLines.push('## Classification');
  mdLines.push('');
  mdLines.push(`- **Excel built-in functions**: ${censusOutput.classificationCounts.excel}`);
  mdLines.push(`- **Custom/UDF functions**: ${censusOutput.classificationCounts.custom}`);
  mdLines.push(
    `- **Tokenizer artifacts**: ${censusOutput.classificationCounts['tokenizer-artifact']}`,
  );
  mdLines.push(
    `- **Total**: ${censusOutput.classificationCounts.excel + censusOutput.classificationCounts.custom + censusOutput.classificationCounts['tokenizer-artifact']}`,
  );
  mdLines.push('');
  mdLines.push('## Function Usage');
  mdLines.push('');
  mdLines.push(
    '| Rank | Function | Cells | % of Cells | Files | Cumulative % | Classification | HyperFormula |',
  );
  mdLines.push(
    '|------|----------|-------|------------|-------|--------------|----------------|--------------|',
  );

  for (let i = 0; i < functionsWithCumulative.length; i++) {
    const f = functionsWithCumulative[i];
    if (!f) continue;
    const hfSupport = f.hyperformulaSupported ? '✓' : '✗';
    mdLines.push(
      `| ${i + 1} | ${f.name} | ${f.cells.toLocaleString()} | ${f.cellsPct.toFixed(2)}% | ${f.files} | ${f.cumulativePct.toFixed(2)}% | ${f.classification} | ${hfSupport} |`,
    );
  }

  fs.writeFileSync(censusMdPath, mdLines.join('\n'), 'utf-8');
  console.log(`Wrote census.md to ${censusMdPath}`);

  console.log('\nTop 10 functions by cell count:');
  for (let i = 0; i < Math.min(10, functionsWithCumulative.length); i++) {
    const f = functionsWithCumulative[i];
    if (!f) continue;
    const hfSupport = f.hyperformulaSupported ? '✓' : '✗';
    console.log(
      `  ${i + 1}. ${f.name}: ${f.cells.toLocaleString()} cells (${f.cellsPct.toFixed(2)}%) [${f.classification}, HF: ${hfSupport}]`,
    );
  }

  console.log('\nCoverage curve (top-N Excel functions):');
  for (const point of censusOutput.coverageCurve) {
    console.log(
      `  Top ${point.topN}: ${point.cellCoveragePct.toFixed(2)}% cells, ${point.fileCoveragePct.toFixed(2)}% files`,
    );
  }

  console.log('\nCensus complete!');
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
