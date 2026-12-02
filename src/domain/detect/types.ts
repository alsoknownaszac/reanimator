/**
 * Error detector types
 */

export interface Finding {
  rule: string; // E.g. 'HARDCODED_CONSTANT'
  cell: string; // Address like "Sheet1!A1"
  message: string; // User-facing message following wording rules
  details?: Record<string, unknown>; // Additional details for plain-English rendering
}

export interface DetectorResult {
  findings: Finding[];
}
