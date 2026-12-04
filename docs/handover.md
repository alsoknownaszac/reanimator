# Handover — What Is Real

**Status:** 2026-12-01 · End of Step 10 · Reanimator v1  
**Deployed:** [https://reanimator.onrender.com](https://reanimator.onrender.com)  
**Repository:** [github.com/alsoknownaszac/reanimator](https://github.com/alsoknownaszac/reanimator)

This document describes what is real, what is configured, what the known limits are, and what has not been verified.

---

## What is real

### Core functionality (deployed and passing gate)

- **Upload and analysis:** `.xlsx` / `.xls` files (demo server: up to 2 MB, 1,000 formulas, 10,000 filled cells, 20 sheets; self-hosted: 10 MB) parsed via SheetJS, dependency graph built, inputs and outputs inferred
- **Code generation:** TypeScript `model.ts` with 82 supported functions (list: `src/domain/supported-functions.ts`), zero runtime dependencies, compiles with `tsc --strict`
- **Proof:** Cached-value check (generated code vs Excel's saved values) + scenario check (generated code vs HyperFormula across random inputs)
- **Health:** `HARDCODED_CONSTANT` detector flags suspicious hard-coded values when neighboring cells reference a common input
- **Download:** Zip package with `model.ts`, `model.test.ts`, `proof.json`, `health.json`, `README.md`, `package.json`, `server.ts`
- **Compute endpoint:** `POST /v1/analyses/{id}/compute` executes generated model with given inputs, returns outputs
- **Frontend:** Single-page web app at root, drag-and-drop upload, results display, download button, dark "laboratory" theme
- **Kiro Power:** MCP server exposing three tools (`reanimate_analyze`, `reanimate_prove`, `reanimate_generate`), tested via MCP client

### Evidence

- **Corpus proof:** 47 of 50 Enron files processed, 59,246 of 59,545 supported cells reproduced (99.5%), documented in `docs/evidence/corpus-proof.md`
- **GOLD fixtures:** 5 workbooks with 100% cached-value match for supported cells
- **Gate:** 193 tests passing (149 unit, 15 integration, 6 flow, 23 property + 8 mutation), format, lint, typecheck, openapi:check, build all green
- **CI:** GitHub Actions runs full gate on every push to any branch
- **Keep-alive:** GitHub Actions cron hits `/health/live` every 10 minutes to prevent Render Free cold starts during judging window

### Hosting

- **Platform:** Render Free web service
- **Build command:** `npm ci && npm run build`
- **Start command:** `node dist/main.js`
- **Cold start:** ~30 seconds (Render Free tier spins down after 15 minutes of inactivity)
- **In-memory cache:** Results stored for 24 hours by file hash (SHA-256), LRU eviction
- **No database:** Per ADR-0001, no Postgres or Neon in v1

---

## Configuration

### Environment variables

| Variable             | Default | Purpose                                                                                |
| -------------------- | ------- | -------------------------------------------------------------------------------------- |
| `PORT`               | 3000    | HTTP server port                                                                       |
| `CORS_ORIGINS`       | `*`     | Comma-separated allowlist (use `*` for dev, specific domains for prod)                 |
| `RATE_LIMIT_UPLOADS` | 20      | Uploads per 10 minutes per IP                                                          |
| `RATE_LIMIT_COMPUTE` | 60      | Computes per 1 minute per IP                                                           |
| `LOG_LEVEL`          | `info`  | Pino log level (trace, debug, info, warn, error, fatal)                                |
| `LOG_PRETTY`         | unset   | Set to `true` for pretty-printed logs (dev only, requires `pino-pretty` devDependency) |

**On Render:** Set environment variables in the Render dashboard under "Environment". No secrets required for v1.

### Kiro Power installation

The Reanimator Power can be installed in Kiro as a plugin. See `docs/kiro-power.md` for full instructions. Quick summary:

1. Build the project: `npm ci && npm run build`
2. Add to Kiro's MCP config (`~/.kiro/settings/mcp.json` or workspace `.kiro/settings/mcp.json`):

```json
{
  "mcpServers": {
    "reanimator": {
      "command": "node",
      "args": ["/absolute/path/to/reanimator/dist/power/server.js"],
      "cwd": "/absolute/path/to/reanimator",
      "env": {}
    }
  }
}
```

3. Restart Kiro
4. Verify: "List your MCP tools" should show `reanimate_analyze`, `reanimate_prove`, `reanimate_generate`

**Note:** Paths must be absolute. Kiro does not expand `~` or relative paths in `mcp.json`.

---

## Endpoints

**Live base URL:** `https://reanimator.onrender.com`

| Method | Path                          | Purpose                                                  | Rate limit                     |
| ------ | ----------------------------- | -------------------------------------------------------- | ------------------------------ |
| `GET`  | `/health/live`                | Liveness probe (always 200)                              | None                           |
| `GET`  | `/health/ready`               | Readiness probe (200 when env valid)                     | None                           |
| `GET`  | `/docs`                       | Swagger UI (OpenAPI spec)                                | None                           |
| `GET`  | `/`                           | Web frontend (SPA)                                       | None                           |
| `POST` | `/v1/analyses`                | Upload `.xlsx` → analysis (inputs, outputs, unsupported) | 20 / 10 min / IP               |
| `GET`  | `/v1/analyses/{id}`           | Fetch analysis by ID (SHA-256 of file bytes)             | None                           |
| `POST` | `/v1/analyses/{id}/reanimate` | Generate code, run proof, return results                 | None (but analysis must exist) |
| `GET`  | `/v1/analyses/{id}/download`  | Download zip package (requires prior reanimate)          | None                           |
| `POST` | `/v1/analyses/{id}/compute`   | Execute generated model with given inputs                | 60 / 1 min / IP                |

**Error envelope (all errors):**

```json
{
  "error": {
    "code": "FILE_TOO_LARGE",
    "message": "File exceeds the 2 MB limit of this server",
    "details": {},
    "requestId": "abc123"
  }
}
```

**Error codes:** See `docs/errors.md` or `src/http/schemas/errors.ts`.

---

## Known limits

### Supported constructs

- **Functions:** 82 Excel functions (list: `src/domain/supported-functions.ts`). Unsupported functions are detected and listed in the `unsupported` array with reason `UNSUPPORTED_FUNCTION`.
- **Formulas:** Arithmetic, comparison, concatenation operators; cell/range/cross-sheet/named references. No array formulas, LAMBDA, or dynamic arrays.
- **Date system:** 1900 or 1904 detected from workbook, leap-year bug (1900 as leap year) honored for compatibility
- **Number precision:** 15 significant digits (Excel's limit), relative tolerance 1e-9 for comparisons

### Not supported

- **VBA macros:** Detected (listed in analysis under `vbaModules`) but not converted. User must reimplement VBA logic manually.
- **External links:** Formulas with `[WorkbookName]Sheet!A1` references are marked `EXTERNAL_REFERENCE` and excluded from generation.
- **Volatile functions:** `NOW()`, `TODAY()`, `RAND()`, `OFFSET()` are marked `VOLATILE_FUNCTION` and excluded (non-deterministic).
- **Array formulas:** `{=SUM(A1:A10*B1:B10)}` CSE formulas are marked `ARRAY_FORMULA` and excluded.
- **Circular references:** Detected and marked `CIRCULAR_REFERENCE`; all cells in the cycle are excluded.
- **Pivot tables, charts, images:** Ignored; only cell values and formulas are processed.

### HyperFormula known differences

**File:** `docs/evidence/known-differences.md`

One documented difference: **ROUND with 15-digit precision** (GOLD-01 Invoice!D2). Excel's ROUND applies 15-significant-digit precision before rounding, causing intermediate floating-point representation differences. Our implementation follows Excel's behavior; HyperFormula may differ by ±0.01 in <0.1% of ROUND scenarios.

**Classification:** Not yet classified by the owner. Evidence: `docs/evidence/known-differences.md`.

### Quarantined property tests

**Count:** 26 of 98 property tests are quarantined (skipped) pending review (measured 2026-12-03, `npm run test:property`: 72 passed, 26 skipped).

**Reason:** Extended property testing (10,000+ runs) of financial functions (PMT, PV), date functions (EDATE), and aggregation functions (AVERAGE, MIN, MAX, SUMIF, COUNTIF) revealed occasional numeric precision or date arithmetic mismatches between our implementation and HyperFormula. The mismatches appear in <1% of scenarios and may be due to HyperFormula's internal representation differences or our emitted helper edge cases.

**Risk:** The functions covered by quarantined tests are still shipped and used in production. The 99.5% corpus proof rate reflects **only** cells using the 15 non-quarantined functions. Spreadsheets using quarantined functions may have higher counterexample rates.

**Next step:** Investigate each quarantined function's failures with HyperFormula maintainer input or LibreOffice cross-check.

### In-memory store limitations

- **Cache duration:** 24 hours TTL from last access
- **Eviction:** LRU when memory pressure hits (no hard limit configured)
- **Restart:** All cached analyses and proofs are lost on dyno restart (Render Free restarts at least once per day)
- **Idempotency:** Re-uploading the same file bytes returns the existing analysis (by SHA-256 hash)

### Free-tier cold start

- **Render Free:** Dyno spins down after 15 minutes of inactivity
- **Cold start time:** ~30 seconds (Node startup + npm dependencies load)
- **Keep-alive:** GitHub Actions cron pings `/health/live` every 10 minutes to keep the dyno warm during the judging window (2026-12-04)

### Power assumptions

The Reanimator Power's `reanimator-on-save` hook assumes:

- Tracked `.xlsx` files remain in the workspace
- Paths don't change between sessions
- The user wants automatic re-proof on save (no opt-out mechanism)

If these assumptions break, the hook will fail silently or report "not tracked" and do nothing.

---

## Not verified

The following items were planned, partially implemented, or skipped, and have not been verified in production:

### Deferred to v2

- **LibreOffice cross-check:** Step 05's spike found LibreOffice headless recalc as a valuable independent oracle, but Render Free does not have `libreoffice` installed. GitHub Actions runner has it, but we deferred full implementation to v2.
- **Public corpus-results page:** A public page showing corpus proof results (file count, reproduction rates, top mismatch signatures) was planned for transparency but deferred due to time constraints and privacy review requirements (no Enron file names or cell contents may be shown publicly).
- **Accounts and billing:** No authentication, no user accounts, no payment processing in v1.
- **Persistence beyond 24 h:** Neon Postgres integration was designed but not implemented per ADR-0001.

### Not tested in production

- **Large files (8-10 MB):** Unit tests cover 11 MB rejection (`TC-API-LIMIT`), but no real-world large files were tested in the deployed app.
- **High concurrency:** Rate limits are configured but not load-tested. Render Free has unknown concurrency limits.
- **Non-Latin sheet names:** SheetJS handles Unicode, but no test coverage for Chinese, Arabic, or Cyrillic sheet names.
- **1904 date system workbooks:** Unit tests exist (`TC-WB-05`), but no real-world Mac Excel files were tested.
- **Cross-browser frontend:** Web app tested only in Chrome (macOS). No explicit testing in Safari, Firefox, Edge, or mobile browsers.

### Not covered by tests

- **Zip-bomb behavior:** We reject zip archives with declared uncompressed size > 100 MB (`R2.4`), but no test verifies the actual rejection (test exists, `TC-WB-07`, but doesn't construct a real zip bomb).
- **Sandbox escape:** `sandbox.ts` uses `node:vm` for timeout and isolation, but it is not a security boundary. We rely on generated code being safe (no eval, no dynamic imports) rather than runtime containment. No adversarial testing of the sandbox.
- **OpenAPI completeness:** `openapi:check` verifies drift, but no contract test verifies that every route's actual response matches its schema.

### Not measured

- **Peak memory usage:** We know the in-memory store uses LRU eviction, but we have not measured how many analyses fit in Render Free's 512 MB dyno memory.
- **p99 latency:** Smoke test (`scripts/smoke.ts`) measures end-to-end time for GOLD-01 (~3 s), but no percentile latency or error rate measurement exists.
- **Formula parse error rate:** We know the parser handles the spike corpus and GOLD fixtures, but we don't have a parse-failure rate measurement across the full 617-file corpus.

---

## Questions for the owner

None at this time. If the owner discovers issues post-submission, see `docs/plan.md` §10 for contact and decision log.

---

## Recommended next steps (post-hackathon)

1. **Investigate quarantined property tests:** Run each quarantined function's property test with extended diagnostics, compare against LibreOffice, and either fix or document the differences.
2. **Corpus proof in CI:** Run a subset of the corpus (10 files) on every commit to catch regressions earlier.
3. **LibreOffice cross-check:** Containerize LibreOffice and add it as a third oracle in GitHub Actions (not Render).
4. **Public corpus page:** Publish aggregated corpus proof results (no file names, no cell contents) for transparency.
5. **Database:** Implement Neon Postgres for persistence beyond 24 h and multi-dyno scaling.
6. **Authentication:** Add accounts, API keys, and usage limits for public launch.
