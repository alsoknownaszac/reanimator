/**
 * Census library for function extraction and counting
 * Part of Spike 01 - Task B (R2)
 */

export interface FunctionCount {
  name: string;
  cells: number;
  cellsPct: number;
  files: number;
  cumulativePct: number;
  classification: 'excel' | 'custom' | 'tokenizer-artifact';
  hyperformulaSupported: boolean;
}

export interface CensusResult {
  totalCells: number;
  formulaCellsWithNoFunction: number;
  functions: FunctionCount[];
}

// Known Excel built-in functions (comprehensive list)
const EXCEL_BUILT_INS = new Set([
  // Math & Trig
  'ABS',
  'ACOS',
  'ACOSH',
  'ACOT',
  'ACOTH',
  'AGGREGATE',
  'ARABIC',
  'ASIN',
  'ASINH',
  'ATAN',
  'ATAN2',
  'ATANH',
  'BASE',
  'CEILING',
  'CEILING.MATH',
  'CEILING.PRECISE',
  'COMBIN',
  'COMBINA',
  'COS',
  'COSH',
  'COT',
  'COTH',
  'CSC',
  'CSCH',
  'DECIMAL',
  'DEGREES',
  'EVEN',
  'EXP',
  'FACT',
  'FACTDOUBLE',
  'FLOOR',
  'FLOOR.MATH',
  'FLOOR.PRECISE',
  'GCD',
  'INT',
  'ISO.CEILING',
  'LCM',
  'LN',
  'LOG',
  'LOG10',
  'MDETERM',
  'MINVERSE',
  'MMULT',
  'MOD',
  'MROUND',
  'MULTINOMIAL',
  'MUNIT',
  'ODD',
  'PI',
  'POWER',
  'PRODUCT',
  'QUOTIENT',
  'RADIANS',
  'RAND',
  'RANDBETWEEN',
  'ROMAN',
  'ROUND',
  'ROUNDDOWN',
  'ROUNDUP',
  'SEC',
  'SECH',
  'SERIESSUM',
  'SIGN',
  'SIN',
  'SINH',
  'SQRT',
  'SQRTPI',
  'SUBTOTAL',
  'SUM',
  'SUMIF',
  'SUMIFS',
  'SUMPRODUCT',
  'SUMSQ',
  'SUMX2MY2',
  'SUMX2PY2',
  'SUMXMY2',
  'TAN',
  'TANH',
  'TRUNC',
  // Statistical
  'AVEDEV',
  'AVERAGE',
  'AVERAGEA',
  'AVERAGEIF',
  'AVERAGEIFS',
  'BETA.DIST',
  'BETA.INV',
  'BINOM.DIST',
  'BINOM.DIST.RANGE',
  'BINOM.INV',
  'CHISQ.DIST',
  'CHISQ.DIST.RT',
  'CHISQ.INV',
  'CHISQ.INV.RT',
  'CHISQ.TEST',
  'CONFIDENCE.NORM',
  'CONFIDENCE.T',
  'CORREL',
  'COUNT',
  'COUNTA',
  'COUNTBLANK',
  'COUNTIF',
  'COUNTIFS',
  'COVARIANCE.P',
  'COVARIANCE.S',
  'DEVSQ',
  'EXPON.DIST',
  'F.DIST',
  'F.DIST.RT',
  'F.INV',
  'F.INV.RT',
  'F.TEST',
  'FISHER',
  'FISHERINV',
  'FORECAST',
  'FORECAST.ETS',
  'FORECAST.ETS.CONFINT',
  'FORECAST.ETS.SEASONALITY',
  'FORECAST.ETS.STAT',
  'FORECAST.LINEAR',
  'FREQUENCY',
  'GAMMA',
  'GAMMA.DIST',
  'GAMMA.INV',
  'GAMMALN',
  'GAMMALN.PRECISE',
  'GAUSS',
  'GEOMEAN',
  'GROWTH',
  'HARMEAN',
  'HYPGEOM.DIST',
  'INTERCEPT',
  'KURT',
  'LARGE',
  'LINEST',
  'LOGEST',
  'LOGNORM.DIST',
  'LOGNORM.INV',
  'MAX',
  'MAXA',
  'MAXIFS',
  'MEDIAN',
  'MIN',
  'MINA',
  'MINIFS',
  'MODE',
  'MODE.MULT',
  'MODE.SNGL',
  'NEGBINOM.DIST',
  'NORM.DIST',
  'NORM.INV',
  'NORM.S.DIST',
  'NORM.S.INV',
  'NORMDIST',
  'NORMINV',
  'NORMSDIST',
  'NORMSINV',
  'PEARSON',
  'PERCENTILE',
  'PERCENTILE.EXC',
  'PERCENTILE.INC',
  'PERCENTRANK',
  'PERCENTRANK.EXC',
  'PERCENTRANK.INC',
  'PERMUT',
  'PERMUTATIONA',
  'PHI',
  'POISSON',
  'POISSON.DIST',
  'PROB',
  'QUARTILE',
  'QUARTILE.EXC',
  'QUARTILE.INC',
  'RANK',
  'RANK.AVG',
  'RANK.EQ',
  'RSQ',
  'SKEW',
  'SKEW.P',
  'SLOPE',
  'SMALL',
  'STANDARDIZE',
  'STDEV',
  'STDEV.P',
  'STDEV.S',
  'STDEVA',
  'STDEVP',
  'STDEVPA',
  'STEYX',
  'T.DIST',
  'T.DIST.2T',
  'T.DIST.RT',
  'T.INV',
  'T.INV.2T',
  'T.TEST',
  'TREND',
  'TRIMMEAN',
  'VAR',
  'VAR.P',
  'VAR.S',
  'VARA',
  'VARP',
  'VARPA',
  'WEIBULL',
  'WEIBULL.DIST',
  'Z.TEST',
  // Logical
  'AND',
  'FALSE',
  'IF',
  'IFERROR',
  'IFNA',
  'IFS',
  'NOT',
  'OR',
  'SWITCH',
  'TRUE',
  'XOR',
  // Text
  'CHAR',
  'CLEAN',
  'CODE',
  'CONCAT',
  'CONCATENATE',
  'DOLLAR',
  'EXACT',
  'FIND',
  'FINDB',
  'FIXED',
  'LEFT',
  'LEFTB',
  'LEN',
  'LENB',
  'LOWER',
  'MID',
  'MIDB',
  'NUMBERVALUE',
  'PROPER',
  'REPLACE',
  'REPLACEB',
  'REPT',
  'RIGHT',
  'RIGHTB',
  'SEARCH',
  'SEARCHB',
  'SUBSTITUTE',
  'T',
  'TEXT',
  'TEXTJOIN',
  'TRIM',
  'UNICHAR',
  'UNICODE',
  'UPPER',
  'VALUE',
  // Date & Time
  'DATE',
  'DATEVALUE',
  'DAY',
  'DAYS',
  'DAYS360',
  'EDATE',
  'EOMONTH',
  'HOUR',
  'ISOWEEKNUM',
  'MINUTE',
  'MONTH',
  'NETWORKDAYS',
  'NETWORKDAYS.INTL',
  'NOW',
  'SECOND',
  'TIME',
  'TIMEVALUE',
  'TODAY',
  'WEEKDAY',
  'WEEKNUM',
  'WORKDAY',
  'WORKDAY.INTL',
  'YEAR',
  'YEARFRAC',
  // Lookup & Reference
  'ADDRESS',
  'AREAS',
  'CHOOSE',
  'COLUMN',
  'COLUMNS',
  'FORMULATEXT',
  'GETPIVOTDATA',
  'HLOOKUP',
  'HYPERLINK',
  'INDEX',
  'INDIRECT',
  'LOOKUP',
  'MATCH',
  'OFFSET',
  'ROW',
  'ROWS',
  'RTD',
  'TRANSPOSE',
  'VLOOKUP',
  'XLOOKUP',
  // Financial
  'ACCRINT',
  'ACCRINTM',
  'AMORDEGRC',
  'AMORLINC',
  'COUPDAYBS',
  'COUPDAYS',
  'COUPDAYSNC',
  'COUPNCD',
  'COUPNUM',
  'COUPPCD',
  'CUMIPMT',
  'CUMPRINC',
  'DB',
  'DDB',
  'DISC',
  'DOLLARDE',
  'DOLLARFR',
  'DURATION',
  'EFFECT',
  'FV',
  'FVSCHEDULE',
  'INTRATE',
  'IPMT',
  'IRR',
  'ISPMT',
  'MDURATION',
  'MIRR',
  'NOMINAL',
  'NPER',
  'NPV',
  'ODDFPRICE',
  'ODDFYIELD',
  'ODDLPRICE',
  'ODDLYIELD',
  'PDURATION',
  'PMT',
  'PPMT',
  'PRICE',
  'PRICEDISC',
  'PRICEMAT',
  'PV',
  'RATE',
  'RECEIVED',
  'RRI',
  'SLN',
  'SYD',
  'TBILLEQ',
  'TBILLPRICE',
  'TBILLYIELD',
  'VDB',
  'XIRR',
  'XNPV',
  'YIELD',
  'YIELDDISC',
  'YIELDMAT',
  // Information
  'CELL',
  'ERROR.TYPE',
  'INFO',
  'ISBLANK',
  'ISERR',
  'ISERROR',
  'ISEVEN',
  'ISFORMULA',
  'ISLOGICAL',
  'ISNA',
  'ISNONTEXT',
  'ISNUMBER',
  'ISODD',
  'ISREF',
  'ISTEXT',
  'N',
  'NA',
  'SHEET',
  'SHEETS',
  'TYPE',
  // Database
  'DAVERAGE',
  'DCOUNT',
  'DCOUNTA',
  'DGET',
  'DMAX',
  'DMIN',
  'DPRODUCT',
  'DSTDEV',
  'DSTDEVP',
  'DSUM',
  'DVAR',
  'DVARP',
  // Engineering
  'BESSELI',
  'BESSELJ',
  'BESSELK',
  'BESSELY',
  'BIN2DEC',
  'BIN2HEX',
  'BIN2OCT',
  'BITAND',
  'BITLSHIFT',
  'BITOR',
  'BITRSHIFT',
  'BITXOR',
  'COMPLEX',
  'CONVERT',
  'DEC2BIN',
  'DEC2HEX',
  'DEC2OCT',
  'DELTA',
  'ERF',
  'ERF.PRECISE',
  'ERFC',
  'ERFC.PRECISE',
  'GESTEP',
  'HEX2BIN',
  'HEX2DEC',
  'HEX2OCT',
  'IMABS',
  'IMAGINARY',
  'IMARGUMENT',
  'IMCONJUGATE',
  'IMCOS',
  'IMCOSH',
  'IMCOT',
  'IMCSC',
  'IMCSCH',
  'IMDIV',
  'IMEXP',
  'IMLN',
  'IMLOG10',
  'IMLOG2',
  'IMPOWER',
  'IMPRODUCT',
  'IMREAL',
  'IMSEC',
  'IMSECH',
  'IMSIN',
  'IMSINH',
  'IMSQRT',
  'IMSUB',
  'IMSUM',
  'IMTAN',
  'OCT2BIN',
  'OCT2DEC',
  'OCT2HEX',
]);

// Known custom/UDF function names from the corpus
const KNOWN_CUSTOM_FUNCTIONS = new Set([
  'DARRON',
  'HPVAL',
  'KRISTI',
  'HPHEA',
  'EARNINGS',
  'ROE',
  'COMMERCIAL',
]);

// Tokenizer artifacts (false positives)
const TOKENIZER_ARTIFACTS = new Set([
  'I', // Likely a cell reference or part of a complex formula misinterpreted
]);

/**
 * Strip string literals from a formula before tokenizing
 * Requirement: R2.5 - String literals must not be counted as function names
 */
function stripStringLiterals(formula: string): string {
  // Replace all quoted strings with empty strings
  return formula.replace(/"[^"]*"/g, '""');
}

/**
 * Extract function names from a formula string
 * Strips _xlfn. prefix and uppercases for normalization
 */
function extractFunctionNames(formula: string): string[] {
  // Strip string literals first
  const cleaned = stripStringLiterals(formula);

  // Match function names: uppercase letters followed by optional digits/underscores, then (
  const regex = /\b([A-Z][A-Z0-9_.]*)\s*\(/gi;
  const matches = [...cleaned.matchAll(regex)];

  return matches
    .map((match) => {
      const name = match[1];
      if (!name) return ''; // Should never happen with this regex
      let funcName = name.toUpperCase();
      // Strip _xlfn. prefix (Excel's namespace for newer functions)
      if (funcName.startsWith('_XLFN.')) {
        funcName = funcName.substring(6);
      }
      return funcName;
    })
    .filter((n) => n.length > 0);
}

/**
 * Classify a function name as excel, custom, or tokenizer-artifact
 */
function classifyFunction(
  name: string,
  hyperformulaFunctions: Set<string>,
): 'excel' | 'custom' | 'tokenizer-artifact' {
  if (TOKENIZER_ARTIFACTS.has(name)) {
    return 'tokenizer-artifact';
  }
  if (KNOWN_CUSTOM_FUNCTIONS.has(name)) {
    return 'custom';
  }
  if (EXCEL_BUILT_INS.has(name)) {
    return 'excel';
  }
  // If not in our list, assume it's custom
  return 'custom';
}

/**
 * Extract and count functions from a list of formulas
 * Used by tests
 */
export function extractAndCountFunctions(
  formulas: string[],
  fileName: string,
  hyperformulaFunctions?: Set<string>,
): CensusResult {
  // Get HyperFormula function list if not provided (for tests)
  const hfFunctions = hyperformulaFunctions || new Set<string>();

  const functionCounts = new Map<
    string,
    { cells: number; files: Set<string>; classification: string; hfSupported: boolean }
  >();
  let formulaCellsWithNoFunction = 0;

  for (const formula of formulas) {
    const functions = extractFunctionNames(formula);

    if (functions.length === 0) {
      // Formula with no function calls
      formulaCellsWithNoFunction++;
    } else {
      // Count each unique function in this cell once
      const uniqueFunctionsInCell = new Set(functions);
      for (const funcName of uniqueFunctionsInCell) {
        const classification = classifyFunction(funcName, hfFunctions);
        const hfSupported = hfFunctions.has(funcName);
        const entry = functionCounts.get(funcName) || {
          cells: 0,
          files: new Set<string>(),
          classification,
          hfSupported,
        };
        entry.cells++;
        entry.files.add(fileName);
        functionCounts.set(funcName, entry);
      }
    }
  }

  const totalCells = formulas.length;

  // Convert to array and compute percentages
  const functions: FunctionCount[] = Array.from(functionCounts.entries()).map(
    ([name, { cells, files, classification, hfSupported }]) => ({
      name,
      cells,
      cellsPct: (cells / totalCells) * 100,
      files: files.size,
      cumulativePct: 0, // Will be computed next
      classification: classification as 'excel' | 'custom' | 'tokenizer-artifact',
      hyperformulaSupported: hfSupported,
    }),
  );

  // Sort by cells descending, then compute cumulative %
  functions.sort((a, b) => b.cells - a.cells);

  return {
    ...computeCumulativePercent(functions, totalCells),
    formulaCellsWithNoFunction,
  };
}

/**
 * Compute cumulative percentages for sorted function list
 * Property: cumulative % must be monotonically increasing and ≤100%
 */
export function computeCumulativePercent(
  functions: Array<{
    name: string;
    cells: number;
    cellsPct?: number;
    files?: number;
    classification?: 'excel' | 'custom' | 'tokenizer-artifact';
    hyperformulaSupported?: boolean;
  }>,
  totalCells?: number,
): { totalCells: number; functions: FunctionCount[]; formulaCellsWithNoFunction?: number } {
  // If totalCells not provided, compute from cells
  const total = totalCells || functions.reduce((sum, f) => sum + f.cells, 0);

  let cumulative = 0;
  const result: FunctionCount[] = functions.map((f) => {
    cumulative += f.cells;
    return {
      name: f.name,
      cells: f.cells,
      cellsPct: f.cellsPct !== undefined ? f.cellsPct : (f.cells / total) * 100,
      files: f.files || 1,
      cumulativePct: (cumulative / total) * 100,
      classification: (f.classification || 'excel') as 'excel' | 'custom' | 'tokenizer-artifact',
      hyperformulaSupported: f.hyperformulaSupported || false,
    };
  });

  return {
    totalCells: total,
    functions: result,
  };
}

export interface CoverageCurvePoint {
  topN: number;
  formulaCellsCovered: number;
  formulaCellsCoveredPct: number;
  filesWithHighCoverage: number;
  filesWithHighCoveragePct: number;
}

/**
 * Compute coverage curve: for top-N Excel functions, what % of formula cells
 * and files are covered
 *
 * A formula cell is "covered" if all its functions are in the top-N Excel set
 * (or if it has no functions).
 *
 * A file has "high coverage" if ≥95% of its formula cells are covered.
 */
export function computeCoverageCurve(
  formulasPerFile: Map<string, string[]>,
  topExcelFunctions: string[],
  nValues: number[],
): CoverageCurvePoint[] {
  const results: CoverageCurvePoint[] = [];

  for (const n of nValues) {
    const topNSet = new Set(topExcelFunctions.slice(0, n));
    let totalFormulaCells = 0;
    let coveredFormulaCells = 0;
    let filesWithHighCoverage = 0;

    for (const [fileName, formulas] of formulasPerFile.entries()) {
      let fileCovered = 0;
      for (const formula of formulas) {
        totalFormulaCells++;
        const functions = extractFunctionNames(formula);

        // Cell is covered if it has no functions OR all functions are in top-N Excel set
        const allFunctionsInTopN = functions.length === 0 || functions.every((f) => topNSet.has(f));

        if (allFunctionsInTopN) {
          coveredFormulaCells++;
          fileCovered++;
        }
      }

      // File has high coverage if ≥95% of its cells are covered
      const fileCoveragePct = formulas.length > 0 ? (fileCovered / formulas.length) * 100 : 0;
      if (fileCoveragePct >= 95) {
        filesWithHighCoverage++;
      }
    }

    results.push({
      topN: n,
      formulaCellsCovered: coveredFormulaCells,
      formulaCellsCoveredPct:
        totalFormulaCells > 0 ? (coveredFormulaCells / totalFormulaCells) * 100 : 0,
      filesWithHighCoverage,
      filesWithHighCoveragePct:
        formulasPerFile.size > 0 ? (filesWithHighCoverage / formulasPerFile.size) * 100 : 0,
    });
  }

  return results;
}
