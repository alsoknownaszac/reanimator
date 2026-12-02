/**
 * List of supported Excel functions (single source of truth)
 *
 * This list is used by:
 * - Graph builder to detect unsupported functions
 * - Analysis builder to mark function usage
 * - Power SKILL.md documentation (enforced by test)
 */

export const SUPPORTED_FUNCTIONS = [
  'ABS',
  'AND',
  'AVERAGE',
  'AVERAGEIFS',
  'CONCAT',
  'COUNTIF',
  'COUNTIFS',
  'DATE',
  'DAY',
  'EDATE',
  'FIND',
  'IF',
  'IFERROR',
  'IFS',
  'INDEX',
  'IRR',
  'LEFT',
  'LEN',
  'MATCH',
  'MAX',
  'MIN',
  'MONTH',
  'NPV',
  'PMT',
  'PV',
  'RIGHT',
  'ROUND',
  'ROUNDDOWN',
  'ROUNDUP',
  'SUM',
  'SUMIF',
  'SUMIFS',
  'VLOOKUP',
  'XLOOKUP',
  'YEAR',
] as const;

export const SUPPORTED_FUNCTIONS_SET = new Set<string>(SUPPORTED_FUNCTIONS);
