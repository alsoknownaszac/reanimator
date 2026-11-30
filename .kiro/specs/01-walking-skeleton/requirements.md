# Step 01 — Walking skeleton + CI + first deploy

**Delivers:** a deployed Fastify service with health routes, Swagger, error envelope and CI.  
**Est:** 3 h

## Requirements

- R1.1 THE SYSTEM SHALL expose `configureApp()` in `src/app.ts` that builds the Fastify instance; `src/main.ts` and every test SHALL use it (no copied bootstrap).
- R1.2 WHEN `GET /health/live` is called THE SYSTEM SHALL return 200 `{ "status": "ok" }`. WHEN `GET /health/ready` is called THE SYSTEM SHALL return 200 when config is valid.
- R1.3 WHEN any route throws an expected domain error THE SYSTEM SHALL return the error envelope with the mapped status; WHEN an unexpected error occurs THE SYSTEM SHALL return 500 `INTERNAL` with no stack trace; every response SHALL carry `X-Request-Id`.
- R1.4 WHEN the service starts with an invalid env THE SYSTEM SHALL exit non-zero naming the invalid variable (zod).
- R1.5 THE SYSTEM SHALL serve Swagger UI at `/docs` and write `docs/openapi.json` via `npm run openapi:write`; `npm run openapi:check` SHALL fail if it differs from the committed file.
- R1.6 THE SYSTEM SHALL apply helmet headers, a CORS allowlist from `CORS_ORIGINS`, a 10 MB body limit and pino logs with request IDs.
- R1.7 A GitHub Actions workflow SHALL run the full gate on every push. A second workflow SHALL GET `/health/live` on the deployed URL every 10 minutes (`DEPLOY_URL` repository variable).
- R1.8 Update `.kiro/steering/tech.md` per ADR-0001 (remove Prisma/Neon for v1; note in-memory cache) and add `docs/adr/0001-no-database-v1.md` if not present.

## Tests

TC-HEALTH-01/02, TC-ERR-01 (envelope), TC-ERR-02 (no stack), TC-CFG-01, TC-OPENAPI-01 (drift).

## Done when

Gate green; owner has created the Render service and the deployed `/health/live` returns 200 (owner pastes the URL).

## Owner action in this step

Create a Render Free web service from the GitHub repo (build `npm ci && npm run build`, start `node dist/main.js`) and paste the URL to Kiro and the tech lead.
