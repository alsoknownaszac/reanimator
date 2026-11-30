# ADR-0001: No database in v1; in-memory cache by file hash

Date: 2026-11-27 · Status: Accepted 2026-11-28 · Owner: Collins

## Context

The original plan used PostgreSQL on Neon with Prisma for analyses and jobs. Six working days remain before the Kiroween deadline. Processing a ≤ 10 MB workbook is fast enough to do synchronously. There are no user accounts and no requirement to keep results beyond a demo session.

## Decision

v1 is stateless apart from an in-memory TTL cache (24 h, max 200 entries, LRU) keyed by the sha256 of the uploaded file. Analyses and results live only in that cache. The download endpoint returns 404 after expiry or restart.

## Alternatives considered

- Neon + Prisma (original plan): adds schema, migrations, connection handling and a second free service to keep alive; ~4–6 hours; no user-visible benefit for the hackathon.
- Render disk: not available on the free plan.

## Consequences

- Render Free restarts or sleeps clear the cache; the frontend re-uploads transparently if the id is unknown.
- `tech.md` steering is updated: Prisma/Neon removed from the stack for v1.
- Revisit when accounts, history or async jobs are added.
