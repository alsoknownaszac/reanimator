---
inclusion: always
---

# Tech stack and house standards

## Stack (deviations require an ADR in `docs/adr/`)

- Node LTS, TypeScript `strict: true`, ESM.
- Fastify with `@fastify/swagger` (OpenAPI generated from route schemas; `docs/openapi.json` committed and drift-checked in CI).
- Validation: zod for config and DTOs; `@fastify/type-provider-zod` or JSON Schema from zod.
- **v1: No database.** In-memory TTL cache (24 h, LRU) keyed by file hash per ADR-0001. Neon + Prisma deferred to v2.
- Spreadsheet: SheetJS (`xlsx`) for parsing and cached values; HyperFormula (GPLv3, `licenseKey: 'gpl-v3'`) as primary engine; LibreOffice headless as independent judge (runs in GitHub Actions, never on the web dyno).
- Tests: Vitest + fast-check (property-based) + Supertest. Lint/format: oxlint + Prettier. Logs: pino, structured, with request IDs.
- Hosting: Render Free (web) + GitHub Actions (heavy jobs). Keep-alive ping configured. No LibreOffice on Render.
- Licence: GPLv3 (file `LICENSE` at repo root).

## Non-negotiable engineering rules

1. **Tests first, failing first.** For every task: write the test from the acceptance criterion, run it, see it fail for the right reason, then implement. Paste the failing run into the task notes.
2. **No claim without evidence.** Never write "works", "passes", "deployed" or "verified" without the command and its output. Unverified items go in a "Not verified" list.
3. **Numbers in floating point are a correctness hazard.** Spreadsheet comparison uses relative tolerance 1e-9 for numbers; money-like outputs are compared as strings formatted to the cell's number format. Never use `parseFloat` on user money; never compare floats with `===` in equivalence checks.
4. **One door per external system.** All LibreOffice calls go through one gateway module with a deterministic fake for tests. Same for the corpus fetcher and the file store.
5. **Controllers are HTTP only.** Route handlers validate, call a service, return a DTO. Domain logic (formula graph, code generation, detectors, comparison) lives in `src/domain/` with no framework, database or filesystem imports, so it is pure and property-testable.
6. **Errors:** one envelope `{ error: { code, message, details, requestId } }`; a catalogue of codes in `docs/errors.md`; expected failures are never `500`; no stack traces in responses. Unimplemented routes return `501 NOT_IMPLEMENTED` in the envelope.
7. **Security defaults:** body-size limit (uploads capped, default 20 MB), MIME and magic-byte check on upload, zip-bomb guard on `.xlsx` (it is a zip), helmet headers, strict CORS allowlist, rate limit on upload, never execute anything from a spreadsheet (no VBA execution, no external links followed).
8. **Idempotency:** conversion jobs are keyed by file hash; re-uploading the same file returns the existing job.
9. **Generated code is a deliverable.** It must compile under `tsc --strict`, have no runtime dependency on HyperFormula or SheetJS, carry a header comment naming the source file hash and Reanimator version, and ship with its own test file that encodes the proof scenarios.
10. **No AI attribution.** Commits, PRs, comments and docs never name an AI as author or co-author. No `Co-Authored-By` trailers, no "Generated with" lines.
11. **Secrets and personal data:** never in code, logs, tests, docs or commits. Corpus files are never committed; no corpus contents appear in docs or demo material without owner review.
12. **Stop, don't guess.** If a requirement is ambiguous, conflicts with a document, or would change scope, security, data or hosting: stop and ask the owner, with a recommended default.

## Commands (the full gate; all must pass before a task is marked done)

```
npm run format:check && npm run lint && npm run typecheck && npm test && npm run test:flow && npm run test:property && npm run openapi:check && npm run build
```

## Reporting rule (applies to build/development tasks only)

**When:** This applies ONLY to prompts that ask you to implement, fix, test, commit or audit code, or to build/development tasks. When the user is USING Reanimator's tools (reanimate_analyze / reanimate_prove / reanimate_generate) or asking questions, answer normally and show the tool results in full; never replace tool results with a build Report.

At the end of every build/development task or prompt, finish with a report titled "## Report" containing:

1. **Summary** — 3 to 5 lines: what was asked, what was done, what the outcome is.

2. **Details** — every file created, changed or deleted (path + one line on what changed); every command run with its result (pass/fail and the key output line); every test added with its ID and its first-run (failing) and final result.

3. **Not done / not verified** — anything skipped, blocked or unobserved, with the reason.

4. **Questions for the owner** — anything that needs a decision, each with a recommended default.

5. **Credits used** for this prompt, if shown.

Never omit the report from a build task, even for a one-line change.

## Session rules (learned from earlier steps; apply to every task)

- Never weaken a check. If a check cannot be implemented exactly as specified, stop and show the exact error; never substitute a simpler check (e.g. "did not throw", "structure only", a transpiler in place of a type checker) and report it as done.

- Never label a failure "acceptable", "known discrepancy" or "exception" yourself; only the tech lead or owner classifies mismatches. Show the evidence instead.

- Never commit with failing tests. Fix, or quarantine with a recorded counterexample.

- Estimated hours are never a reason to stop. Report real elapsed time only.

- Never change an expected test value to match the implementation without an independent oracle result shown side by side.

- Every claim in a Report carries its evidence (command + key output line or count).

- Never mark a step done unless every requirement passed with evidence.

- When asked to paste a file in the Report, paste its full contents, never a summary or "see file".

- Do not push. Commit only with the messages given.

- Never edit test/support/oracle-compare.ts or add oracle exceptions without tech-lead approval. Propose changes in the report instead.

- Never use --no-verify or any other way to bypass hooks. If a hook fails, stop and report the output.
