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
  'COUNTIF',
  'COUNTIFS',
  'EDATE',
  'FIND',
  'IF',
  'IFERROR',
  'INDEX',
  'LEFT',
  'LEN',
  'MATCH',
  'MAX',
  'MIN',
  'PMT',
  'PV',
  'RIGHT',
  'ROUND',
  'SUM',
  'SUMIF',
  'SUMIFS',
  'VLOOKUP',
  'XLOOKUP',
] as const;

export const SUPPORTED_FUNCTIONS_SET = new Set<string>(SUPPORTED_FUNCTIONS);
