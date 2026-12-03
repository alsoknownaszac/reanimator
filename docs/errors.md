# Error Codes

All errors follow the envelope: `{ error: { code, message, details?, requestId } }`

Expected failures are never `500`.

## Client Errors (4xx)

- **400 INVALID_INPUT** — Malformed JSON, prototype pollution attempt, or invalid request body
- **400 FILE_MISSING** — No file provided in multipart upload
- **404 ANALYSIS_NOT_FOUND** — Analysis ID not found
- **404 NOT_FOUND** — No route for this method and path (browsers asking for HTML get the 404 page instead)
- **404 PROOF_NOT_FOUND** — Proof not yet generated for this analysis
- **409 ALREADY_REANIMATED** — This analysis was already reanimated; use GET to fetch results
- **413 FILE_TOO_LARGE** — File exceeds 10 MB limit
- **415 UNSUPPORTED_FILE_TYPE** — File is not a `.xlsx` file
- **422 WORKBOOK_UNREADABLE** — Failed to parse workbook
- **422 NO_FORMULAS** — This workbook has no formulas to convert
- **422 WORKBOOK_TOO_COMPLEX** — Workbook exceeds complexity limits (details: { limit, value, max })
  - `FORMULA_LENGTH` — Formula exceeds 8,192 characters (Excel's limit)
  - `NESTING_DEPTH` — Formula nesting exceeds 64 levels (Excel's limit)
  - `FORMULA_CELLS` — Workbook exceeds MAX_FORMULA_CELLS (env, default 20,000)
  - `SHEETS` — Workbook exceeds MAX_SHEETS (env, default 100)
- **429 RATE_LIMITED** — Rate limit exceeded (upload: 20 req/10 min; compute: 60 req/1 min)

## Server Errors (5xx)

- **500 INTERNAL** — Unexpected server error
- **501 NOT_IMPLEMENTED** — Endpoint or feature not yet implemented
- **503 BUSY** — Reanimator is busy. Please try again in a minute. (Retry-After header set to 60)
- **504 JOB_TIMEOUT** — Analysis or code generation timed out. The workbook may be too complex.

## Usage

```typescript
throw new AppError('FILE_TOO_LARGE', 'File exceeds 10 MB limit', 413);
```

Error handler maps these to the envelope and sets the HTTP status code.
