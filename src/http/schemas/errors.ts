/**
 * Error definitions and domain error class
 */

export type ErrorCode =
  | 'INTERNAL'
  | 'FILE_MISSING'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_FILE_TYPE'
  | 'WORKBOOK_UNREADABLE'
  | 'WORKBOOK_TOO_COMPLEX'
  | 'NO_FORMULAS'
  | 'ANALYSIS_NOT_FOUND'
  | 'NOT_FOUND'
  | 'INVALID_CELL_REF'
  | 'NOTHING_TO_GENERATE'
  | 'NOT_REANIMATED'
  | 'INVALID_INPUT'
  | 'PROOF_TIMEOUT'
  | 'COMPUTATION_ERROR'
  | 'RATE_LIMITED'
  | 'BUSY'
  | 'JOB_TIMEOUT';

export interface ErrorEnvelope {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
    requestId: string;
  };
}

export class DomainError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly statusCode: number = 400,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

/**
 * Maps error codes to HTTP status codes
 */
export const ERROR_CODE_TO_STATUS: Record<ErrorCode, number> = {
  INTERNAL: 500,
  FILE_MISSING: 400,
  FILE_TOO_LARGE: 413,
  UNSUPPORTED_FILE_TYPE: 415,
  WORKBOOK_UNREADABLE: 422,
  WORKBOOK_TOO_COMPLEX: 422,
  NO_FORMULAS: 422,
  ANALYSIS_NOT_FOUND: 404,
  NOT_FOUND: 404,
  INVALID_CELL_REF: 400,
  NOTHING_TO_GENERATE: 422,
  NOT_REANIMATED: 409,
  INVALID_INPUT: 400,
  PROOF_TIMEOUT: 504,
  COMPUTATION_ERROR: 500,
  RATE_LIMITED: 429,
  BUSY: 503,
  JOB_TIMEOUT: 504,
};

// Convenience wrapper
export class AppError extends DomainError {
  constructor(code: ErrorCode, message: string, statusCode?: number, details?: unknown) {
    super(code, message, statusCode ?? ERROR_CODE_TO_STATUS[code], details);
  }
}
