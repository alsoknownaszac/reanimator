# Step 01 Design: Walking skeleton + CI + first deploy

## Overview

This step builds the foundational Fastify application with health endpoints, error handling, OpenAPI documentation, configuration management, and CI/CD infrastructure. The design follows the architecture in `docs/plan.md` §4 and creates the shared bootstrap pattern that all future code will use.

## Architecture

```
src/
  app.ts              configureApp() - returns configured Fastify instance
  main.ts             Entry point - calls configureApp() and listens
  config/
    env.ts            Zod schema for environment validation
  http/
    plugins/
      error-handler.ts    Global error handling with envelope
      request-id.ts       Request ID generation and X-Request-Id header
    routes/
      health.ts           Health check routes
    schemas/
      errors.ts           Error envelope type definitions

test/
  integration/
    health.test.ts    TC-HEALTH-01, TC-HEALTH-02
    error.test.ts     TC-ERR-01, TC-ERR-02
  unit/
    config.test.ts    TC-CFG-01

.github/
  workflows/
    ci.yml            Run full gate on push
    keepalive.yml     Ping deployed service every 10 min

docs/
  openapi.json        Generated OpenAPI spec (committed)

render.yaml           Render service configuration
```

## Components

### 1. Configuration (R1.4)

**File:** `src/config/env.ts`

```typescript
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default('0.0.0.0'),
  CORS_ORIGINS: z.string().transform((s) => s.split(',').map((o) => o.trim())),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(): Env {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const firstError = result.error.errors[0];
    console.error(
      `Invalid environment variable: ${firstError.path.join('.')} - ${firstError.message}`,
    );
    process.exit(1);
  }
  return result.data;
}
```

### 2. App Bootstrap (R1.1, R1.6)

**File:** `src/app.ts`

```typescript
import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUI from '@fastify/swagger-ui';
import { type Env } from './config/env.js';
import { errorHandler } from './http/plugins/error-handler.js';
import { requestId } from './http/plugins/request-id.js';
import { healthRoutes } from './http/routes/health.js';

export function configureApp(env: Env) {
  const fastify = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      transport:
        env.NODE_ENV === 'development'
          ? {
              target: 'pino-pretty',
              options: { colorize: true },
            }
          : undefined,
    },
    bodyLimit: 10 * 1024 * 1024, // 10 MB
    requestIdLogLabel: 'requestId',
    genReqId: () => crypto.randomUUID(),
  });

  // Plugins (order matters)
  fastify.register(requestId);
  fastify.register(helmet);
  fastify.register(cors, {
    origin: env.CORS_ORIGINS,
  });

  // Swagger
  fastify.register(swagger, {
    openapi: {
      info: {
        title: 'Reanimator API',
        version: '0.1.0',
        description:
          'Turn your spreadsheet into owned, documented API code, with proof it matches Excel.',
      },
      servers: [{ url: 'http://localhost:3000' }],
    },
  });
  fastify.register(swaggerUI, {
    routePrefix: '/docs',
  });

  // Error handling
  fastify.setErrorHandler(errorHandler);

  // Routes
  fastify.register(healthRoutes);

  return fastify;
}
```

### 3. Error Handling (R1.3)

**File:** `src/http/plugins/error-handler.ts`

Error envelope structure: `{ error: { code, message, details?, requestId } }`

Domain errors (expected):

- `FILE_MISSING`, `FILE_TOO_LARGE`, `UNSUPPORTED_FILE_TYPE`, `WORKBOOK_UNREADABLE`, `NO_FORMULAS` → 400/413/415/422
- `ANALYSIS_NOT_FOUND` → 404
- `NOT_REANIMATED`, `NOTHING_TO_GENERATE` → 409/422

Unexpected errors → 500 `INTERNAL` with no stack trace

Request ID from fastify's genReqId, added to every response via X-Request-Id header.

**File:** `src/http/schemas/errors.ts`

Defines `DomainError` class and error code mappings.

### 4. Health Routes (R1.2)

**File:** `src/http/routes/health.ts`

- `GET /health/live` → 200 `{ status: "ok" }`
- `GET /health/ready` → 200 `{ status: "ok" }` (config already validated at startup)

### 5. OpenAPI (R1.5)

Scripts:

- `npm run openapi:write` - generates `docs/openapi.json` from route schemas
- `npm run openapi:check` - fails if `docs/openapi.json` differs from current schemas

Implementation: use `fastify.swagger()` to get spec, write to file, compare hashes.

### 6. CI Workflows (R1.7)

**`.github/workflows/ci.yml`:**

- Trigger: push to any branch
- Steps: checkout, setup Node LTS, npm ci, run full gate
- Full gate: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run test:flow && npm run openapi:check && npm run build`

**`.github/workflows/keepalive.yml`:**

- Trigger: cron every 10 minutes
- Steps: curl `$DEPLOY_URL/health/live`, expect 200
- Skip if `DEPLOY_URL` repository variable not set
- Only run during judging window (manual toggle or date range)

### 7. Render Configuration (R1.7, owner action)

**`render.yaml`:**

```yaml
services:
  - type: web
    name: reanimator
    env: node
    plan: free
    buildCommand: npm ci && npm run build
    startCommand: node dist/main.js
    healthCheckPath: /health/live
    envVars:
      - key: NODE_ENV
        value: production
      - key: CORS_ORIGINS
        value: '*'
      - key: LOG_LEVEL
        value: info
```

### 8. Update tech.md (R1.8)

Remove references to "PostgreSQL on Neon via Prisma" and add note about in-memory cache per ADR-0001.

## Test Strategy

### TC-HEALTH-01: /health/live returns 200

- Inject GET /health/live
- Assert status 200, body `{ status: "ok" }`

### TC-HEALTH-02: /health/ready returns 200

- Inject GET /health/ready
- Assert status 200

### TC-ERR-01: Domain error returns envelope

- Throw a known domain error from a test route
- Assert correct status code, envelope structure, no stack trace
- Assert X-Request-Id header present

### TC-ERR-02: Unexpected error returns 500 INTERNAL

- Throw generic Error from test route
- Assert 500, code "INTERNAL", no stack trace
- Assert X-Request-Id header present

### TC-CFG-01: Invalid env exits with error

- Mock process.env with invalid value
- Call loadEnv()
- Assert process.exit(1) called, error message names the variable

### TC-OPENAPI-01: Drift check fails when spec changed

- Generate openapi.json
- Modify a route schema
- Run openapi:check
- Assert exit code 1

## Dependencies to Install

Production:

```bash
npm install fastify @fastify/swagger @fastify/swagger-ui @fastify/helmet @fastify/cors zod pino
```

Development:

```bash
npm install -D @types/node supertest @fastify/type-provider-zod pino-pretty
```

## Acceptance Criteria

- [ ] Full gate passes (format, lint, typecheck, test, build)
- [ ] All 6 tests pass (TC-HEALTH-01/02, TC-ERR-01/02, TC-CFG-01, TC-OPENAPI-01)
- [ ] `npm run build && node dist/main.js` starts server
- [ ] curl /health/live returns 200
- [ ] curl /docs returns Swagger UI HTML
- [ ] CI workflow green
- [ ] Keep-alive workflow skips when DEPLOY_URL not set
- [ ] render.yaml committed
- [ ] tech.md updated per ADR-0001
- [ ] Commit created: "Step 01: walking skeleton"
