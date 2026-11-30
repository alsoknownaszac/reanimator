# Step 01 Tasks: Walking skeleton + CI + first deploy

## Task 1: Install dependencies and setup structure

- Install production deps: fastify, @fastify/swagger, @fastify/swagger-ui, @fastify/helmet, @fastify/cors, zod, pino
- Install dev deps: supertest, pino-pretty, @fastify/type-provider-zod
- Create directory structure: src/config, src/http/plugins, src/http/routes, src/http/schemas, test/integration, test/unit, .github/workflows

## Task 2: Config management (R1.4) + TC-CFG-01

- **Test first:** Write test/unit/config.test.ts (TC-CFG-01) - mock invalid env, assert exit
- **Implement:** Create src/config/env.ts with zod schema and loadEnv()
- **Verify:** Run test, see it pass

## Task 3: Error handling infrastructure (R1.3) + TC-ERR-01, TC-ERR-02

- **Test first:** Write test/integration/error.test.ts (TC-ERR-01, TC-ERR-02) - both fail initially
- **Implement:**
  - src/http/schemas/errors.ts - DomainError class, error mappings
  - src/http/plugins/error-handler.ts - errorHandler function
  - src/http/plugins/request-id.ts - request ID middleware
- **Verify:** Run tests, see them pass

## Task 4: Bootstrap and health routes (R1.1, R1.2, R1.6) + TC-HEALTH-01, TC-HEALTH-02

- **Test first:** Write test/integration/health.test.ts (TC-HEALTH-01, TC-HEALTH-02) - both fail
- **Implement:**
  - src/http/routes/health.ts - health endpoints
  - src/app.ts - configureApp() with all plugins
  - src/main.ts - entry point
- **Verify:** Run tests, see them pass

## Task 5: OpenAPI generation (R1.5) + TC-OPENAPI-01

- **Implement:**
  - Add openapi:write script to package.json
  - Add openapi:check script to package.json
  - Generate initial docs/openapi.json
- **Test:** Write test/integration/openapi.test.ts (TC-OPENAPI-01) - drift detection
- **Verify:** Run test, see it pass

## Task 6: CI workflows (R1.7)

- **Implement:**
  - .github/workflows/ci.yml - full gate on push
  - .github/workflows/keepalive.yml - ping deployed URL with DEPLOY_URL guard
- **Verify:** Commit and check workflow syntax (workflows will run on push)

## Task 7: Render configuration

- **Implement:**
  - Create render.yaml with free plan config
- **Verify:** Validate YAML syntax

## Task 8: Update tech.md (R1.8)

- **Implement:**
  - Remove Prisma/Neon references from tech.md
  - Add note about in-memory cache per ADR-0001
- **Verify:** Read updated file

## Task 9: Integration verification

- **Verify:** Run full gate: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run test:flow && npm run openapi:check && npm run build`
- **Verify:** Start server locally: `npm run build && node dist/main.js`
- **Verify:** curl /health/live → 200
- **Verify:** curl /health/ready → 200
- **Verify:** curl /docs → HTML with "swagger-ui"

## Task 10: Update build sequence and commit

- **Implement:**
  - Update docs/build-sequence.md Step 01 status to ✓
  - Record actual hours
- **Commit:** "Step 01: walking skeleton"
- **Do not push**

---

## Test Execution Order

1. TC-CFG-01 (config validation)
2. TC-ERR-01, TC-ERR-02 (error handling)
3. TC-HEALTH-01, TC-HEALTH-02 (health endpoints)
4. TC-OPENAPI-01 (drift check)

All tests must fail first before implementation.
