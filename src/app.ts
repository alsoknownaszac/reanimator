/**
 * Application bootstrap
 * Exports configureApp() used by main.ts and all tests
 */
import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUI from '@fastify/swagger-ui';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { type Env } from './config/env.js';
import { createWorkerPool, type WorkerPoolService } from './services/worker-pool.js';
import { errorHandler } from './http/plugins/error-handler.js';
import { requestId } from './http/plugins/request-id.js';
import { validateRequestBody } from './http/middleware/validate-request-body.js';
import { healthRoutes } from './http/routes/health.js';
import { analysesRoutes } from './http/routes/analyses.js';
import { reanimateRoutes } from './http/routes/reanimate.js';
import { downloadRoutes } from './http/routes/download.js';
import { computeRoutes } from './http/routes/compute.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const require = createRequire(import.meta.url);
// Zip library for the in-browser code preview, served same-origin so the CSP allows it
const jszipDir = dirname(require.resolve('jszip/dist/jszip.min.js'));

export async function configureApp(env: Env, workerPool?: WorkerPoolService) {
  // Create worker pool if not provided (tests can inject a mock)
  const pool = workerPool || createWorkerPool(env);
  // Check if pino-pretty is available (dev mode)
  let prettyTransport;
  try {
    if (env.NODE_ENV === 'development') {
      await import('pino-pretty');
      prettyTransport = {
        target: 'pino-pretty',
        options: { colorize: true },
      };
    }
  } catch {
    // pino-pretty not available (production), use plain pino
  }

  const fastify = Fastify({
    logger: prettyTransport
      ? {
          level: env.LOG_LEVEL,
          transport: prettyTransport,
        }
      : {
          level: env.LOG_LEVEL,
        },
    bodyLimit: 11 * 1024 * 1024, // just above 10 MB to allow multipart overhead (files)
    genReqId: () => crypto.randomUUID(),
    trustProxy: env.TRUST_PROXY_HOPS > 0,
  });

  // Plugins (order matters)
  fastify.register(requestId);
  fastify.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
      },
    },
  });
  fastify.register(cors, {
    origin: env.CORS_ORIGINS,
  });

  // Rate limiting
  await fastify.register(rateLimit, {
    global: false,
    errorResponseBuilder: (request, context) => {
      return {
        error: {
          code: 'RATE_LIMITED',
          message: `Rate limit exceeded, retry in ${context.after}`,
          requestId: request.id,
        },
      };
    },
  });

  // Multipart for file uploads
  fastify.register(multipart, {
    limits: {
      fileSize: 10 * 1024 * 1024, // 10 MB
      files: 1,
    },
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

  // Static files (web/)
  fastify.register(fastifyStatic, {
    root: join(__dirname, '../web'),
    prefix: '/',
    extensions: ['html'],
    index: ['index.html'],
  });

  fastify.register(fastifyStatic, {
    root: jszipDir,
    prefix: '/vendor/',
    decorateReply: false,
    allowedPath: (pathName) => pathName === '/jszip.min.js',
  });

  // Static files (demo/ samples)
  fastify.register(fastifyStatic, {
    root: join(__dirname, '../demo'),
    prefix: '/samples/',
    decorateReply: false,
  });

  // Error handling
  fastify.setErrorHandler(errorHandler);

  // Global request body validation (prototype pollution defense)
  fastify.addHook('preHandler', validateRequestBody);

  // Routes
  fastify.register(healthRoutes);
  fastify.register(analysesRoutes, { prefix: '/v1', env, workerPool: pool });
  fastify.register(reanimateRoutes, { prefix: '/v1', env, workerPool: pool });
  fastify.register(downloadRoutes, { prefix: '/v1' });
  fastify.register(computeRoutes, { prefix: '/v1', env });

  // Cleanup on close
  fastify.addHook('onClose', async () => {
    await pool.destroy();
  });

  return fastify;
}
